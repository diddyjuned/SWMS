"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clientUuidSchema, locationFormSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";

export async function createLocationAction(
  formData: FormData,
): Promise<void> {
  const user = await requireRole("ADMIN", "GUDANG");

  const parsed = locationFormSchema.safeParse({
    kode: formData.get("kode"),
    nama: formData.get("nama"),
  });
  if (!parsed.success) {
    redirect("/lokasi?error=format");
  }

  const existing = await db.location.findUnique({
    where: { kode: parsed.data.kode },
    select: { id: true },
  });
  if (existing) {
    redirect("/lokasi?error=kode");
  }

  const created = await db.location.create({
    data: { kode: parsed.data.kode, nama: parsed.data.nama },
    select: { id: true },
  });

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: "LOCATION_CREATED",
      entityType: "LOCATION",
      entityId: created.id,
      metadata: { kode: parsed.data.kode, nama: parsed.data.nama },
    },
  });

  redirect("/lokasi?sukses=ditambah");
}

export async function updateLocationAction(
  formData: FormData,
): Promise<void> {
  const user = await requireRole("ADMIN", "GUDANG");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/lokasi?error=tidak-ditemukan");
  }
  const locationId = parsedId.data;

  const existing = await db.location.findUnique({
    where: { id: locationId },
    select: { id: true, kode: true },
  });
  if (!existing) {
    redirect("/lokasi?error=tidak-ditemukan");
  }

  const parsed = locationFormSchema.safeParse({
    kode: formData.get("kode"),
    nama: formData.get("nama"),
  });
  if (!parsed.success) {
    redirect(`/lokasi/${locationId}/edit?error=format`);
  }

  if (parsed.data.kode !== existing.kode) {
    const duplicate = await db.location.findUnique({
      where: { kode: parsed.data.kode },
      select: { id: true },
    });
    if (duplicate) {
      redirect(`/lokasi/${locationId}/edit?error=kode`);
    }
  }

  await db.location.update({
    where: { id: locationId },
    data: { kode: parsed.data.kode, nama: parsed.data.nama },
  });

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: "LOCATION_UPDATED",
      entityType: "LOCATION",
      entityId: locationId,
      metadata: { kode: parsed.data.kode },
    },
  });

  redirect("/lokasi?sukses=diubah");
}

export async function deleteLocationAction(
  formData: FormData,
): Promise<void> {
  const user = await requireRole("ADMIN", "GUDANG");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/lokasi?error=tidak-ditemukan");
  }
  const locationId = parsedId.data;

  const existing = await db.location.findUnique({
    where: { id: locationId },
    select: { id: true, kode: true, nama: true },
  });
  if (!existing) {
    redirect("/lokasi?error=tidak-ditemukan");
  }

  const itemCount = await db.item.count({
    where: { locationId },
  });
  if (itemCount > 0) {
    redirect("/lokasi?error=dipakai");
  }

  await db.location.delete({ where: { id: locationId } });

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: "LOCATION_DELETED",
      entityType: "LOCATION",
      entityId: locationId,
      metadata: { kode: existing.kode, nama: existing.nama },
    },
  });

  redirect("/lokasi?sukses=dihapus");
}
