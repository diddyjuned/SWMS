"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  approvalDecisionSchema,
  clientUuidSchema,
} from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";

export async function decideRequestAction(formData: FormData): Promise<void> {
  const user = await requireRole("APPROVER");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/persetujuan?error=tidak-ditemukan");
  }
  const requestId = parsedId.data;

  const parsed = approvalDecisionSchema.safeParse({
    keputusan: formData.get("keputusan"),
    catatan: formData.get("catatan"),
  });
  if (!parsed.success) {
    redirect(`/persetujuan/${requestId}?error=catatan-wajib`);
  }
  const keputusan = parsed.data.keputusan;
  const catatan = parsed.data.catatan;

  const request = await db.goodsRequest.findUnique({
    where: { id: requestId },
    select: { id: true, nomor: true, status: true, pemintaId: true },
  });
  if (!request) {
    redirect("/persetujuan?error=tidak-ditemukan");
  }
  if (request.status !== "DIAJUKAN") {
    redirect(`/persetujuan/${requestId}?error=status`);
  }

  await db.$transaction(async (tx) => {
    await tx.goodsRequest.update({
      where: { id: requestId },
      data: { status: keputusan },
    });

    await tx.approval.create({
      data: {
        requestId,
        approverId: user.id,
        keputusan,
        catatan,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action:
          keputusan === "DISETUJUI"
            ? "REQUEST_APPROVED"
            : "REQUEST_REJECTED",
        entityType: "REQUEST",
        entityId: requestId,
        metadata: { keputusan, catatan },
      },
    });

    const gudangUsers = await tx.user.findMany({
      where: { role: "GUDANG", aktif: true },
      select: { id: true },
    });
    const recipientIds = [request.pemintaId, ...gudangUsers.map((g) => g.id)];
    await tx.notification.createMany({
      data: recipientIds.map((userId) => ({
        userId,
        pesan:
          keputusan === "DISETUJUI"
            ? `Permintaan ${request.nomor} DISETUJUI approver. Catatan: ${catatan}`
            : `Permintaan ${request.nomor} DITOLAK approver. Catatan: ${catatan}`,
      })),
    });
  });

  redirect(
    `/persetujuan/${requestId}?sukses=${keputusan === "DISETUJUI" ? "disetujui" : "ditolak"}`,
  );
}
