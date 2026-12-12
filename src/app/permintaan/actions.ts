"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  clientUuidSchema,
  createRequestSchema,
  requestItemSchema,
} from "@/lib/validators";
import { nextRequestNumber } from "@/lib/requests";
import { requireRole } from "@/lib/auth/dal";

export async function createRequestAction(
  formData: FormData,
): Promise<void> {
  const user = await requireRole("PEMINTA");
  const backToForm = (code: string) => `/permintaan/tambah?error=${code}`;

  const parsed = createRequestSchema.safeParse({
    keperluan: formData.get("keperluan"),
    clientUuid: formData.get("clientUuid"),
  });
  if (!parsed.success) {
    redirect(backToForm("format"));
  }

  const existing = await db.goodsRequest.findUnique({
    where: { clientUuid: parsed.data.clientUuid },
    select: { id: true },
  });
  if (existing) {
    redirect(`/permintaan/${existing.id}?sukses=ditambah`);
  }

  const rawItemIds = formData.getAll("itemId");
  const rawQuantities = formData.getAll("jumlah");
  if (rawItemIds.length === 0 || rawItemIds.length !== rawQuantities.length) {
    redirect(backToForm("item"));
  }

  const merged = new Map<string, number>();
  for (let i = 0; i < rawItemIds.length; i += 1) {
    const row = requestItemSchema.safeParse({
      itemId: rawItemIds[i],
      jumlah: rawQuantities[i],
    });
    if (!row.success) {
      redirect(backToForm("item"));
    }
    merged.set(
      row.data.itemId,
      (merged.get(row.data.itemId) ?? 0) + row.data.jumlah,
    );
  }
  if (merged.size === 0) {
    redirect(backToForm("item"));
  }

  const itemIds = [...merged.keys()];
  const masterItems = await db.item.findMany({
    where: { id: { in: itemIds }, aktif: true },
    select: { id: true },
  });
  if (masterItems.length !== itemIds.length) {
    redirect(backToForm("item"));
  }

  const now = new Date();
  const prefix = `REQ-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-`;

  const requestId = await db.$transaction(async (tx) => {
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
        keperluan: parsed.data.keperluan,
        status: "DIAJUKAN",
        isEmergency: false,
        clientUuid: parsed.data.clientUuid,
      },
      select: { id: true },
    });

    await tx.requestItem.createMany({
      data: itemIds.map((itemId) => ({
        requestId: request.id,
        itemId,
        jumlahDiminta: merged.get(itemId) ?? 0,
        jumlahDikeluarkan: 0,
      })),
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "REQUEST_CREATED",
        entityType: "REQUEST",
        entityId: request.id,
        metadata: { nomor, clientUuid: parsed.data.clientUuid },
      },
    });

    const gudangUsers = await tx.user.findMany({
      where: { role: "GUDANG", aktif: true },
      select: { id: true },
    });
    if (gudangUsers.length > 0) {
      await tx.notification.createMany({
        data: gudangUsers.map((gudang) => ({
          userId: gudang.id,
          pesan: `Permintaan baru ${nomor} dari ${user.nama} menunggu pengecekan stok.`,
        })),
      });
    }

    return request.id;
  });

  redirect(`/permintaan/${requestId}?sukses=ditambah`);
}

export async function confirmReceiptAction(formData: FormData): Promise<void> {
  const user = await requireRole("PEMINTA");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/permintaan");
  }
  const requestId = parsedId.data;

  const request = await db.goodsRequest.findUnique({
    where: { id: requestId },
    select: { id: true, nomor: true, status: true, pemintaId: true },
  });
  if (!request || request.pemintaId !== user.id) {
    redirect("/permintaan");
  }
  if (request.status !== "DIKELUARKAN") {
    redirect(`/permintaan/${requestId}?error=status`);
  }

  await db.$transaction(async (tx) => {
    await tx.goodsRequest.update({
      where: { id: requestId },
      data: { status: "SELESAI" },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "REQUEST_RECEIPT_CONFIRMED",
        entityType: "REQUEST",
        entityId: requestId,
        metadata: { nomor: request.nomor },
      },
    });

    const gudangUsers = await tx.user.findMany({
      where: { role: "GUDANG", aktif: true },
      select: { id: true },
    });
    if (gudangUsers.length > 0) {
      await tx.notification.createMany({
        data: gudangUsers.map((gudang) => ({
          userId: gudang.id,
          pesan: `Permintaan ${request.nomor} telah diterima peminta (SELESAI).`,
        })),
      });
    }
  });

  redirect(`/permintaan/${requestId}?sukses=diterima`);
}
