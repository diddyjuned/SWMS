"use server";

import bcrypt from "bcrypt";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clientUuidSchema, createUserSchema } from "@/lib/validators";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/dal";
import { roleHomePath } from "@/lib/auth";

// Setiap action otorisasi ulang dari sesi server-side (bukan dari client).
async function requireAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role !== "ADMIN") {
    redirect(`${roleHomePath(user.role)}?akses=ditolak`);
  }
  return user;
}

export async function createUserAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();

  const parsed = createUserSchema.safeParse({
    nama: formData.get("nama"),
    username: formData.get("username"),
    password: formData.get("password"),
    role: formData.get("role"),
  });
  if (!parsed.success) {
    redirect("/admin/pengguna?error=format");
  }

  const existing = await db.user.findUnique({
    where: { username: parsed.data.username },
    select: { id: true },
  });
  if (existing) {
    redirect("/admin/pengguna?error=username");
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const created = await db.user.create({
    data: {
      nama: parsed.data.nama,
      username: parsed.data.username,
      passwordHash,
      role: parsed.data.role,
      aktif: true,
    },
    select: { id: true },
  });

  await db.auditLog.create({
    data: {
      userId: admin.id,
      action: "USER_CREATED",
      entityType: "USER",
      entityId: created.id,
      metadata: { username: parsed.data.username, role: parsed.data.role },
    },
  });

  redirect("/admin/pengguna?sukses=ditambah");
}

export async function toggleUserActiveAction(
  formData: FormData,
): Promise<void> {
  const admin = await requireAdmin();

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/admin/pengguna?error=tidak-ditemukan");
  }

  // Admin tidak boleh menonaktifkan akunnya sendiri.
  if (parsedId.data === admin.id) {
    redirect("/admin/pengguna?error=diri-sendiri");
  }

  const target = await db.user.findUnique({
    where: { id: parsedId.data },
    select: { id: true, username: true, aktif: true },
  });
  if (!target) {
    redirect("/admin/pengguna?error=tidak-ditemukan");
  }

  const updated = await db.user.update({
    where: { id: target.id },
    data: { aktif: !target.aktif },
    select: { aktif: true },
  });

  await db.auditLog.create({
    data: {
      userId: admin.id,
      action: updated.aktif ? "USER_ACTIVATED" : "USER_DEACTIVATED",
      entityType: "USER",
      entityId: target.id,
      metadata: { username: target.username, aktif: updated.aktif },
    },
  });

  redirect("/admin/pengguna?sukses=diubah");
}
