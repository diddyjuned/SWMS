"use server";

import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  clientUuidSchema,
  gudangCheckSchema,
  issueItemSchema,
} from "@/lib/validators";
import {
  calculateStock,
  createLowStockNotificationsIfCrossed,
  type StockMovementLike,
} from "@/lib/stock";
import { movementClientUuid } from "@/lib/goodsReceipts";
import { requireRole } from "@/lib/auth/dal";

export async function checkRequestAction(formData: FormData): Promise<void> {
  const user = await requireRole("GUDANG");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }
  const requestId = parsedId.data;

  const parsed = gudangCheckSchema.safeParse({
    perluPengadaan:
      formData.get("perluPengadaan") === "true" ? "true" : "false",
    catatanGudang: formData.get("catatanGudang"),
  });
  if (!parsed.success) {
    redirect(`/permintaan-gudang/${requestId}?error=format`);
  }
  if (parsed.data.perluPengadaan && !parsed.data.catatanGudang) {
    redirect(`/permintaan-gudang/${requestId}?error=catatan-wajib`);
  }

  const request = await db.goodsRequest.findUnique({
    where: { id: requestId },
    select: { id: true, nomor: true, status: true, pemintaId: true },
  });
  if (!request) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }
  if (request.status !== "DIAJUKAN") {
    redirect(
      `/permintaan-gudang/${requestId}?error=status`,
    );
  }

  const catatanGudang = parsed.data.catatanGudang ?? null;
  const perluPengadaan = parsed.data.perluPengadaan;

  await db.$transaction(async (tx) => {
    await tx.goodsRequest.update({
      where: { id: requestId },
      data: { perluPengadaan, catatanGudang },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "REQUEST_GUDANG_CHECKED",
        entityType: "REQUEST",
        entityId: requestId,
        metadata: { perluPengadaan, catatanGudang },
      },
    });

    await tx.notification.create({
      data: {
        userId: request.pemintaId,
        pesan: perluPengadaan
          ? `Permintaan ${request.nomor} ditandai Perlu Pengadaan oleh gudang.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`
          : `Permintaan ${request.nomor} sudah dicek gudang.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`,
      },
    });
  });

  redirect(`/permintaan-gudang/${requestId}?sukses=diperiksa`);
}

class IssueValidationError extends Error {
  constructor(
    public code: "stok" | "diminta" | "kosong" | "status",
    public itemKode?: string,
  ) {
    super(code);
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function issueRequestAction(formData: FormData): Promise<void> {
  const user = await requireRole("GUDANG");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }
  const requestId = parsedId.data;

  const parsedIssueUuid = clientUuidSchema.safeParse(
    formData.get("issueClientUuid"),
  );
  if (!parsedIssueUuid.success) {
    redirect(`/permintaan-gudang/${requestId}?error=format`);
  }
  const issueClientUuid = parsedIssueUuid.data;

  const rawItemIds = formData.getAll("itemId");
  const rawQuantities = formData.getAll("jumlah");
  if (rawItemIds.length === 0 || rawItemIds.length !== rawQuantities.length) {
    redirect(`/permintaan-gudang/${requestId}?error=format`);
  }

  const merged = new Map<string, number>();
  for (let i = 0; i < rawItemIds.length; i += 1) {
    const row = issueItemSchema.safeParse({
      itemId: rawItemIds[i],
      jumlah: rawQuantities[i],
    });
    if (!row.success) {
      redirect(`/permintaan-gudang/${requestId}?error=format`);
    }
    merged.set(
      row.data.itemId,
      (merged.get(row.data.itemId) ?? 0) + row.data.jumlah,
    );
  }
  const totalIssued = [...merged.values()].reduce(
    (total, jumlah) => total + jumlah,
    0,
  );
  if (totalIssued <= 0) {
    redirect(`/permintaan-gudang/${requestId}?error=kosong`);
  }

  const itemIds = [...merged.keys()];

  try {
    await db.$transaction(async (tx) => {
      // Kunci baris permintaan & item agar stok tidak bisa negatif saat
      // dua pengeluaran berjalan bersamaan.
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM requests WHERE id = ${requestId}::uuid FOR UPDATE`,
      );

      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: {
          id: true,
          nomor: true,
          status: true,
          pemintaId: true,
          items: {
            select: {
              itemId: true,
              jumlahDiminta: true,
              jumlahDikeluarkan: true,
              item: { select: { kode: true, nama: true, satuan: true } },
            },
          },
        },
      });
      if (!request) {
        throw new IssueValidationError("status");
      }
      if (request.status !== "DISETUJUI") {
        throw new IssueValidationError("status");
      }

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id::text IN (${Prisma.join(itemIds)}) ORDER BY id FOR UPDATE`,
      );

      const grouped = await tx.stockMovement.groupBy({
        by: ["itemId", "tipe"],
        where: { itemId: { in: itemIds } },
        _sum: { jumlah: true },
      });
      const movementsByItem = new Map<string, StockMovementLike[]>();
      for (const row of grouped) {
        const list = movementsByItem.get(row.itemId) ?? [];
        list.push({ tipe: row.tipe, jumlah: row._sum.jumlah ?? 0 });
        movementsByItem.set(row.itemId, list);
      }

      const issuedMeta: {
        itemId: string;
        kode: string;
        jumlah: number;
        stockBefore: number;
      }[] =
        [];
      for (const itemId of itemIds) {
        const jumlah = merged.get(itemId) ?? 0;
        if (jumlah === 0) continue;
        const requestItem = request.items.find(
          (row) => row.itemId === itemId,
        );
        if (!requestItem) {
          throw new IssueValidationError("diminta");
        }
        const sisaDisetujui =
          requestItem.jumlahDiminta - requestItem.jumlahDikeluarkan;
        if (jumlah > sisaDisetujui) {
          throw new IssueValidationError("diminta", requestItem.item.kode);
        }
        const stock = calculateStock(movementsByItem.get(itemId) ?? []);
        if (jumlah > stock) {
          throw new IssueValidationError("stok", requestItem.item.kode);
        }
        issuedMeta.push({
          itemId,
          kode: requestItem.item.kode,
          jumlah,
          stockBefore: stock,
        });
      }
      if (issuedMeta.length === 0) {
        throw new IssueValidationError("kosong");
      }

      await tx.stockMovement.createMany({
        data: issuedMeta.map((row) => ({
          itemId: row.itemId,
          tipe: "KELUAR" as const,
          jumlah: row.jumlah,
          refType: "REQUEST",
          refId: requestId,
          userId: user.id,
          clientUuid: movementClientUuid(
            issueClientUuid,
            `ISSUE:${row.itemId}`,
          ),
        })),
      });

      for (const row of issuedMeta) {
        await createLowStockNotificationsIfCrossed(tx, {
          itemId: row.itemId,
          stockBefore: row.stockBefore,
          stockAfter: row.stockBefore - row.jumlah,
          refNomor: request.nomor,
        });
      }

      for (const row of issuedMeta) {
        await tx.requestItem.update({
          where: {
            requestId_itemId: { requestId, itemId: row.itemId },
          },
          data: { jumlahDikeluarkan: { increment: row.jumlah } },
        });
      }

      await tx.goodsRequest.update({
        where: { id: requestId },
        data: { status: "DIKELUARKAN" },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "REQUEST_ISSUED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: {
            nomor: request.nomor,
            items: issuedMeta,
            issueClientUuid,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: request.pemintaId,
          pesan: `Barang untuk permintaan ${request.nomor} sudah dikeluarkan gudang. Silakan konfirmasi penerimaan.`,
        },
      });
      // Latensi database remote (pooler) bisa melebihi timeout default 5 dtk.
    }, { maxWait: 10_000, timeout: 30_000 });
  } catch (error) {
    if (error instanceof IssueValidationError) {
      const itemParam = error.itemKode
        ? `&item=${encodeURIComponent(error.itemKode)}`
        : "";
      redirect(
        `/permintaan-gudang/${requestId}?error=${error.code}${itemParam}`,
      );
    }
    if (isUniqueViolation(error)) {
      // Pengiriman ganda dengan issueClientUuid yang sama sudah tercatat.
      const existing = await db.stockMovement.findFirst({
        where: {
          clientUuid: movementClientUuid(
            issueClientUuid,
            `ISSUE:${itemIds[0]}`,
          ),
        },
        select: { id: true },
      });
      if (existing) {
        redirect(`/permintaan-gudang/${requestId}?sukses=dikeluarkan`);
      }
      redirect(`/permintaan-gudang/${requestId}?error=format`);
    }
    throw error;
  }

  redirect(`/permintaan-gudang/${requestId}?sukses=dikeluarkan`);
}
