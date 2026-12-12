"use server";

import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path, { basename } from "node:path";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  goodsReceiptItemSchema,
  goodsReceiptSchema,
} from "@/lib/validators";
import {
  movementClientUuid,
  nextGoodsReceiptNumber,
} from "@/lib/goodsReceipts";
import { requireRole } from "@/lib/auth/dal";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const UPLOAD_DIR = path.join(
  process.cwd(),
  "public",
  "uploads",
  "goods-receipts",
);

function formText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

class PhotoValidationError extends Error {}

async function saveReceiptPhoto(file: File): Promise<string> {
  if (file.size === 0) {
    return "";
  }
  const extension = PHOTO_EXTENSIONS[file.type];
  if (!extension) {
    throw new PhotoValidationError("Format foto harus JPG, PNG, atau WebP.");
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new PhotoValidationError("Ukuran foto melebihi 5 MB.");
  }

  await mkdir(UPLOAD_DIR, { recursive: true });
  const filename = `${randomUUID()}.${extension}`;
  await writeFile(
    path.join(UPLOAD_DIR, filename),
    Buffer.from(await file.arrayBuffer()),
  );
  return `/uploads/goods-receipts/${filename}`;
}

async function deleteSavedPhoto(fotoUrl: string): Promise<void> {
  if (!fotoUrl) {
    return;
  }
  await unlink(path.join(UPLOAD_DIR, basename(fotoUrl))).catch(
    () => undefined,
  );
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function createGoodsReceiptAction(
  formData: FormData,
): Promise<void> {
  const user = await requireRole("GUDANG");
  const backToForm = (code: string) => `/barang-masuk/tambah?error=${code}`;

  const parsed = goodsReceiptSchema.safeParse({
    nomorSurat: formText(formData, "nomorSurat"),
    tanggal: formText(formData, "tanggal"),
    pengirim: formData.get("pengirim"),
    catatan: formData.get("catatan"),
    clientUuid: formData.get("clientUuid"),
  });
  if (!parsed.success) {
    redirect(backToForm("format"));
  }
  const receiptInput = parsed.data;

  // Idempotent: pengiriman ulang dengan client_uuid yang sama tidak
  // membuat receipt/movement ganda.
  const existingReceipt = await db.goodsReceipt.findUnique({
    where: { clientUuid: receiptInput.clientUuid },
    select: { id: true },
  });
  if (existingReceipt) {
    redirect(`/barang-masuk/${existingReceipt.id}?sukses=ditambah`);
  }

  const rawItemIds = formData.getAll("itemId");
  const rawQuantities = formData.getAll("jumlah");
  if (rawItemIds.length === 0 || rawItemIds.length !== rawQuantities.length) {
    redirect(backToForm("item"));
  }

  const merged = new Map<string, number>();
  for (let i = 0; i < rawItemIds.length; i += 1) {
    const row = goodsReceiptItemSchema.safeParse({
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

  const requestedNumber = receiptInput.nomorSurat?.trim() ?? "";
  if (requestedNumber) {
    const duplicate = await db.goodsReceipt.findUnique({
      where: { nomorSurat: requestedNumber },
      select: { id: true },
    });
    if (duplicate) {
      redirect(backToForm("nomor"));
    }
  }

  const foto = formData.get("foto");
  let fotoUrl = "";
  if (foto instanceof File) {
    try {
      fotoUrl = await saveReceiptPhoto(foto);
    } catch (error) {
      if (error instanceof PhotoValidationError) {
        redirect(backToForm("foto"));
      }
      throw error;
    }
  }

  const tanggal =
    receiptInput.tanggal instanceof Date ? receiptInput.tanggal : new Date();

  let receiptId = "";
  try {
    receiptId = await db.$transaction(async (tx) => {
      let nomorSurat = requestedNumber;
      if (!nomorSurat) {
        const year = tanggal.getUTCFullYear();
        const existing = await tx.goodsReceipt.findMany({
          where: { nomorSurat: { startsWith: `BM-${year}-` } },
          select: { nomorSurat: true },
        });
        nomorSurat = nextGoodsReceiptNumber(
          existing.map((row) => row.nomorSurat),
          year,
        );
      }

      const receipt = await tx.goodsReceipt.create({
        data: {
          nomorSurat,
          tanggal,
          pengirim: receiptInput.pengirim,
          catatan: receiptInput.catatan ?? null,
          fotoUrl: fotoUrl || null,
          createdBy: user.id,
          clientUuid: receiptInput.clientUuid,
        },
        select: { id: true },
      });

      await tx.goodsReceiptItem.createMany({
        data: itemIds.map((itemId) => ({
          receiptId: receipt.id,
          itemId,
          jumlah: merged.get(itemId) ?? 0,
        })),
      });

      await tx.stockMovement.createMany({
        data: itemIds.map((itemId) => ({
          itemId,
          tipe: "MASUK" as const,
          jumlah: merged.get(itemId) ?? 0,
          refType: "GOODS_RECEIPT",
          refId: receipt.id,
          userId: user.id,
          clientUuid: movementClientUuid(receiptInput.clientUuid, itemId),
        })),
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "GOODS_RECEIPT_CREATED",
          entityType: "GOODS_RECEIPT",
          entityId: receipt.id,
          metadata: {
            nomorSurat,
            itemCount: itemIds.length,
            clientUuid: receiptInput.clientUuid,
          },
        },
      });

      return receipt.id;
    });
  } catch (error) {
    await deleteSavedPhoto(fotoUrl);
    if (isUniqueViolation(error)) {
      // Tabrakan nomor surat / client_uuid: cek apakah replay idempotent.
      const existing = await db.goodsReceipt.findUnique({
        where: { clientUuid: receiptInput.clientUuid },
        select: { id: true },
      });
      if (existing) {
        receiptId = existing.id;
      } else {
        redirect(backToForm("nomor"));
      }
    } else {
      throw error;
    }
  }

  redirect(`/barang-masuk/${receiptId}?sukses=ditambah`);
}
