"use server";

import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { emergencyOutboundSchema } from "@/lib/validators";
import {
  calculateStock,
  createLowStockNotificationsIfCrossed,
} from "@/lib/stock";
import { movementClientUuid } from "@/lib/goodsReceipts";
import { nextRequestNumber } from "@/lib/requests";
import { requireRole } from "@/lib/auth/dal";

class EmergencyStockError extends Error {}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function createEmergencyOutboundAction(
  formData: FormData,
): Promise<void> {
  const user = await requireRole("GUDANG");
  const backToForm = (code: string) =>
    `/barang-keluar-darurat/tambah?error=${code}`;

  const parsed = emergencyOutboundSchema.safeParse({
    itemId: formData.get("itemId"),
    jumlah: formData.get("jumlah"),
    alasan: formData.get("alasan"),
    dipakaiOleh: formData.get("dipakaiOleh"),
    clientUuid: formData.get("clientUuid"),
  });
  if (!parsed.success) {
    redirect(backToForm("format"));
  }
  const input = parsed.data;

  const existing = await db.goodsRequest.findUnique({
    where: { clientUuid: input.clientUuid },
    select: { id: true },
  });
  if (existing) {
    redirect("/barang-keluar-darurat?sukses=darurat-dibuat");
  }

  const item = await db.item.findUnique({
    where: { id: input.itemId },
    select: { id: true, kode: true, nama: true, aktif: true },
  });
  if (!item || !item.aktif) {
    redirect(backToForm("item"));
  }

  const now = new Date();
  const prefix = `REQ-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-`;

  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id = ${item.id}::uuid FOR UPDATE`,
      );

      const grouped = await tx.stockMovement.groupBy({
        by: ["itemId", "tipe"],
        where: { itemId: item.id },
        _sum: { jumlah: true },
      });
      const stock = calculateStock(
        grouped.map((row) => ({
          tipe: row.tipe,
          jumlah: row._sum.jumlah ?? 0,
        })),
      );
      if (input.jumlah > stock) {
        throw new EmergencyStockError(
          `Stok ${item.kode} hanya ${stock}.`,
        );
      }

      const existingNumbers = await tx.goodsRequest.findMany({
        where: { nomor: { startsWith: prefix } },
        select: { nomor: true },
      });
      const nomor = nextRequestNumber(
        existingNumbers.map((row) => row.nomor),
        now,
      );

      const request = await tx.goodsRequest.create({
        data: {
          nomor,
          pemintaId: user.id,
          keperluan: input.alasan,
          status: "SELESAI",
          isEmergency: true,
          alasanDarurat: input.alasan,
          dipakaiOleh: input.dipakaiOleh,
          clientUuid: input.clientUuid,
        },
        select: { id: true },
      });

      await tx.requestItem.create({
        data: {
          requestId: request.id,
          itemId: item.id,
          jumlahDiminta: input.jumlah,
          jumlahDikeluarkan: input.jumlah,
        },
      });

      await tx.stockMovement.create({
        data: {
          itemId: item.id,
          tipe: "KELUAR",
          jumlah: input.jumlah,
          refType: "EMERGENCY",
          refId: request.id,
          userId: user.id,
          clientUuid: movementClientUuid(
            input.clientUuid,
            `EMERGENCY:${item.id}`,
          ),
        },
      });

      await createLowStockNotificationsIfCrossed(tx, {
        itemId: item.id,
        stockBefore: stock,
        stockAfter: stock - input.jumlah,
        refNomor: nomor,
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "EMERGENCY_ISSUED",
          entityType: "REQUEST",
          entityId: request.id,
          metadata: {
            nomor,
            itemId: item.id,
            kode: item.kode,
            jumlah: input.jumlah,
            alasan: input.alasan,
            dipakaiOleh: input.dipakaiOleh,
            clientUuid: input.clientUuid,
          },
        },
      });

      const reviewers = await tx.user.findMany({
        where: { role: { in: ["APPROVER", "ADMIN"] }, aktif: true },
        select: { id: true },
      });
      if (reviewers.length > 0) {
        await tx.notification.createMany({
          data: reviewers.map((reviewer) => ({
            userId: reviewer.id,
            pesan: `Barang keluar darurat ${nomor} (${item.kode} x${input.jumlah}) dicatat ${user.nama} dan perlu ditinjau.`,
          })),
        });
      }

      return request.id;
      // Latensi database remote (pooler) bisa melebihi timeout default 5 dtk.
    }, { maxWait: 10_000, timeout: 30_000 });
  } catch (error) {
    if (error instanceof EmergencyStockError) {
      redirect(
        `${backToForm("stok")}&item=${encodeURIComponent(item.kode)}`,
      );
    }
    if (isUniqueViolation(error)) {
      const replay = await db.goodsRequest.findUnique({
        where: { clientUuid: input.clientUuid },
        select: { id: true },
      });
      if (replay) {
        redirect("/barang-keluar-darurat?sukses=darurat-dibuat");
      }
      redirect(backToForm("format"));
    }
    throw error;
  }

  redirect("/barang-keluar-darurat?sukses=darurat-dibuat");
}
