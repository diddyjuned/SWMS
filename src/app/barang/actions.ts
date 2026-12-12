"use server";

import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { clientUuidSchema, itemFormSchema } from "@/lib/validators";
import { nextItemCode } from "@/lib/items";
import { requireRole } from "@/lib/auth/dal";

function formText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function nextGeneratedCode(): Promise<string> {
  const rows = await db.item.findMany({
    where: { kode: { startsWith: "BRG-" } },
    select: { kode: true },
  });
  return nextItemCode(rows.map((row) => row.kode));
}

export async function createItemAction(formData: FormData): Promise<void> {
  const user = await requireRole("ADMIN", "GUDANG");

  const parsed = itemFormSchema.safeParse({
    kode: formText(formData, "kode"),
    nama: formData.get("nama"),
    spesifikasi: formData.get("spesifikasi"),
    satuan: formData.get("satuan"),
    kategori: formData.get("kategori"),
    stokMinimum: formData.get("stokMinimum"),
    locationId: formData.get("locationId"),
  });
  if (!parsed.success) {
    redirect("/barang/tambah?error=format");
  }

  const data: Prisma.ItemUncheckedCreateInput = {
    kode: "",
    nama: parsed.data.nama,
    spesifikasi: parsed.data.spesifikasi ?? null,
    satuan: parsed.data.satuan,
    kategori: parsed.data.kategori ?? null,
    stokMinimum: parsed.data.stokMinimum,
    locationId: parsed.data.locationId ?? null,
    aktif: true,
  };

  let created: { id: string; kode: string };
  const requestedCode = parsed.data.kode?.trim() ?? "";

  if (requestedCode) {
    const existing = await db.item.findUnique({
      where: { kode: requestedCode },
      select: { id: true },
    });
    if (existing) {
      redirect("/barang/tambah?error=kode");
    }
    try {
      created = await db.item.create({
        data: { ...data, kode: requestedCode },
        select: { id: true, kode: true },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        redirect("/barang/tambah?error=kode");
      }
      throw error;
    }
  } else {
    // Kode otomatis dari nomor terbesar; ulangi bila tabrakan unik (race).
    created = await (async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const kode = await nextGeneratedCode();
        try {
          return await db.item.create({
            data: { ...data, kode },
            select: { id: true, kode: true },
          });
        } catch (error) {
          if (isUniqueViolation(error) && attempt < 2) {
            continue;
          }
          throw error;
        }
      }
      throw new Error("Tidak dapat membuat kode barang otomatis.");
    })();
  }

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: "ITEM_CREATED",
      entityType: "ITEM",
      entityId: created.id,
      metadata: { kode: created.kode, nama: parsed.data.nama },
    },
  });

  redirect(`/barang/${created.id}?sukses=ditambah`);
}

export async function updateItemAction(formData: FormData): Promise<void> {
  const user = await requireRole("ADMIN", "GUDANG");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/barang?error=tidak-ditemukan");
  }
  const itemId = parsedId.data;

  const existing = await db.item.findUnique({
    where: { id: itemId },
    select: { id: true, kode: true },
  });
  if (!existing) {
    redirect("/barang?error=tidak-ditemukan");
  }

  const parsed = itemFormSchema.safeParse({
    kode: formText(formData, "kode"),
    nama: formData.get("nama"),
    spesifikasi: formData.get("spesifikasi"),
    satuan: formData.get("satuan"),
    kategori: formData.get("kategori"),
    stokMinimum: formData.get("stokMinimum"),
    locationId: formData.get("locationId"),
  });
  if (!parsed.success) {
    redirect(`/barang/${itemId}/edit?error=format`);
  }

  const kode = parsed.data.kode?.trim() ? parsed.data.kode : existing.kode;
  if (kode !== existing.kode) {
    const duplicate = await db.item.findUnique({
      where: { kode },
      select: { id: true },
    });
    if (duplicate) {
      redirect(`/barang/${itemId}/edit?error=kode`);
    }
  }

  try {
    await db.item.update({
      where: { id: itemId },
      data: {
        kode,
        nama: parsed.data.nama,
        spesifikasi: parsed.data.spesifikasi ?? null,
        satuan: parsed.data.satuan,
        kategori: parsed.data.kategori ?? null,
        stokMinimum: parsed.data.stokMinimum,
        locationId: parsed.data.locationId ?? null,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      redirect(`/barang/${itemId}/edit?error=kode`);
    }
    throw error;
  }

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: "ITEM_UPDATED",
      entityType: "ITEM",
      entityId: itemId,
      metadata: { kode },
    },
  });

  redirect(`/barang/${itemId}?sukses=diubah`);
}

export async function toggleItemActiveAction(
  formData: FormData,
): Promise<void> {
  const user = await requireRole("ADMIN", "GUDANG");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/barang?error=tidak-ditemukan");
  }

  const existing = await db.item.findUnique({
    where: { id: parsedId.data },
    select: { id: true, kode: true, aktif: true },
  });
  if (!existing) {
    redirect("/barang?error=tidak-ditemukan");
  }

  const updated = await db.item.update({
    where: { id: existing.id },
    data: { aktif: !existing.aktif },
    select: { aktif: true },
  });

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: updated.aktif ? "ITEM_ACTIVATED" : "ITEM_DEACTIVATED",
      entityType: "ITEM",
      entityId: existing.id,
      metadata: { kode: existing.kode, aktif: updated.aktif },
    },
  });

  redirect(`/barang/${existing.id}?sukses=status-diubah`);
}

export async function deleteItemAction(formData: FormData): Promise<void> {
  const user = await requireRole("ADMIN", "GUDANG");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/barang?error=tidak-ditemukan");
  }
  const itemId = parsedId.data;

  const existing = await db.item.findUnique({
    where: { id: itemId },
    select: { id: true, kode: true, nama: true },
  });
  if (!existing) {
    redirect("/barang?error=tidak-ditemukan");
  }

  const [movementCount, receiptItemCount, requestItemCount] =
    await Promise.all([
      db.stockMovement.count({ where: { itemId } }),
      db.goodsReceiptItem.count({ where: { itemId } }),
      db.requestItem.count({ where: { itemId } }),
    ]);

  // Barang yang sudah pernah bermutasi dipakai tidak boleh dihapus agar
  // ledger stock_movements tetap utuh; gunakan Nonaktifkan.
  if (movementCount > 0 || receiptItemCount > 0 || requestItemCount > 0) {
    redirect(`/barang/${itemId}?error=terkunci`);
  }

  await db.item.delete({ where: { id: itemId } });

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: "ITEM_DELETED",
      entityType: "ITEM",
      entityId: itemId,
      metadata: { kode: existing.kode, nama: existing.nama },
    },
  });

  redirect("/barang?sukses=dihapus");
}
