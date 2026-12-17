"use server";

import bcrypt from "bcrypt";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { changePasswordSchema } from "@/lib/validators";
import { clearSessionCookie, getCurrentUser } from "./dal";

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) {
    try {
      await db.auditLog.create({
        data: {
          kapalId: user.kapalId,
          userId: user.id,
          action: "LOGOUT",
          entityType: "USER",
          entityId: user.id,
          metadata: { username: user.username },
        },
      });
    } catch (error) {
      console.error("Gagal mencatat audit logout", error);
    }
  }
  await clearSessionCookie();
  redirect("/login");
}

/**
 * Ganti kata sandi mandiri — ONLINE-ONLY via Server Action. Sandi tidak
 * pernah masuk outbox/Dexie (payload operasi tersimpan di IndexedDB).
 * Mengarahkan kembali ke halaman akun dengan kode status.
 */
export async function changePasswordAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  const parsed = changePasswordSchema.safeParse({
    currentPassword: String(formData.get("currentPassword") ?? ""),
    newPassword: String(formData.get("newPassword") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });
  if (!parsed.success) {
    redirect("/akun/ganti-sandi?error=format");
  }
  const record = await db.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  const ok = record
    ? await bcrypt.compare(parsed.data.currentPassword, record.passwordHash)
    : false;
  if (!ok) {
    redirect("/akun/ganti-sandi?error=salah");
  }
  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await db.user.update({
    where: { id: user.id },
    data: { passwordHash },
  });
  await db.auditLog.create({
    data: {
      kapalId: user.kapalId,
      userId: user.id,
      action: "PASSWORD_CHANGED",
      entityType: "USER",
      entityId: user.id,
      metadata: { username: user.username },
    },
  });
  redirect("/akun/ganti-sandi?sukses=1");
}
