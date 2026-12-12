import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import {
  OPERATION_ROLES,
  processSyncOperation,
  type ProcessContext,
} from "@/lib/sync/handlers";
import { syncBatchSchema } from "@/lib/sync/schemas";

// Batch sinkronisasi diproses berurutan; beri ruang untuk transaksi remote.
export const maxDuration = 60;

/**
 * POST /api/sync — endpoint sinkronisasi serverless.
 * Body: { operations: [{ client_uuid, operation_type, payload, dependency_id?, schema_version? }] } (maks. 10)
 * Response: { serverTime, results: [{ client_uuid, operation_type, status, message, entity_id, nomor }] }
 * Status per operasi: SUCCESS | CONFLICT | FAILED | AUTH_REQUIRED.
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Body harus JSON yang valid." },
      { status: 400 },
    );
  }

  const parsed = syncBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: `Batch tidak valid: ${parsed.error.issues[0]?.message ?? "format salah"}`,
      },
      { status: 400 },
    );
  }
  const operations = parsed.data.operations;
  const serverTime = new Date().toISOString();

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      {
        serverTime,
        results: operations.map((op) => ({
          client_uuid: op.client_uuid,
          operation_type: op.operation_type,
          status: "AUTH_REQUIRED" as const,
          message: "Sesi berakhir. Masuk kembali menggunakan akun yang sama.",
          entity_type: null,
          entity_id: null,
          nomor: null,
        })),
      },
      { status: 401 },
    );
  }

  const ctx: ProcessContext = { resultsByClientUuid: new Map() };
  const results = [];

  for (const op of operations) {
    const allowedRoles = OPERATION_ROLES[op.operation_type];
    if (!allowedRoles.includes(user.role)) {
      const message = `Role ${user.role} tidak berhak menjalankan ${op.operation_type}.`;
      try {
        const existingLog = await db.syncLog.findUnique({
          where: { clientUuid: op.client_uuid },
          select: { userId: true },
        });
        // Jangan timpa log aktivitas milik akun lain pada UUID yang sama.
        if (!existingLog || existingLog.userId === user.id) {
          await db.syncLog.upsert({
            where: { clientUuid: op.client_uuid },
            create: {
              clientUuid: op.client_uuid,
              userId: user.id,
              entityType: op.operation_type,
              action: op.operation_type,
              status: "KONFLIK",
              message,
              syncedAt: new Date(),
            },
            update: { status: "KONFLIK", message, syncedAt: new Date() },
          });
        }
      } catch {
        // Log bersifat tambahan; kegagalan log tidak menggagalkan hasil.
      }
      results.push({
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "CONFLICT" as const,
        message,
        entity_type: null,
        entity_id: null,
        nomor: null,
      });
      ctx.resultsByClientUuid.set(op.client_uuid, {
        entityId: null,
        nomor: null,
        status: "CONFLICT",
      });
      continue;
    }

    // Dependensi harus sudah berhasil (batch ini atau sinkronisasi sebelumnya).
    if (op.dependency_id) {
      const dependencyResult = ctx.resultsByClientUuid.get(op.dependency_id);
      if (dependencyResult && dependencyResult.status !== "SUCCESS") {
        const message =
          "Operasi prasyarat gagal atau konflik, operasi ini tidak diproses.";
        results.push({
          client_uuid: op.client_uuid,
          operation_type: op.operation_type,
          status: "CONFLICT" as const,
          message,
          entity_type: null,
          entity_id: null,
          nomor: null,
        });
        ctx.resultsByClientUuid.set(op.client_uuid, {
          entityId: null,
          nomor: null,
          status: "CONFLICT",
        });
        continue;
      }
    }

    const result = await processSyncOperation(op, user, ctx);
    results.push(result);
  }

  return NextResponse.json({ serverTime, results });
}
