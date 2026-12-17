"use server";

import bcrypt from "bcrypt";
import { redirect } from "next/navigation";
import { db, withDbRetry } from "@/lib/db";
import { loginSchema } from "@/lib/validators";
import { setSessionCookie } from "@/lib/auth/dal";

// Hash dummy agar kegagalan login selalu membayar biaya bcrypt.compare yang
// sama, baik username tidak terdaftar, nonaktif, maupun kata sandi salah.
const DUMMY_PASSWORD_HASH =
  "$2b$10$7GjpTh3DIweagRmbuV.v6.H6HuOMmqyYDrqP3h5W7DHKZaUB1V9nm";

export async function loginAction(formData: FormData): Promise<void> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    redirect("/login?error=1");
  }

  const user = await withDbRetry(
    () =>
      db.user.findUnique({
        where: { username: parsed.data.username },
        select: {
          id: true,
          passwordHash: true,
          role: true,
          aktif: true,
          kapalId: true,
          kapal: { select: { aktif: true } },
        },
      }),
    "loginAction",
  );

  // Satu pesan generik untuk semua kegagalan agar tidak membocorkan
  // username mana yang terdaftar/aktif. Kapal nonaktif juga ditolak di sini
  // (dan di DAL untuk sesi berjalan) dengan pesan yang sama.
  if (!user || !user.aktif || (user.kapal && !user.kapal.aktif)) {
    await bcrypt.compare(parsed.data.password, DUMMY_PASSWORD_HASH);
    redirect("/login?error=1");
  }

  const passwordOk = await bcrypt.compare(
    parsed.data.password,
    user.passwordHash,
  );
  if (!passwordOk) {
    redirect("/login?error=1");
  }

  try {
    await db.auditLog.create({
      data: {
        kapalId: user.kapalId,
        userId: user.id,
        action: "LOGIN_SUCCESS",
        entityType: "USER",
        entityId: user.id,
        metadata: { username: parsed.data.username },
      },
    });
  } catch (error) {
    console.error("Gagal mencatat audit login", error);
  }

  await setSessionCookie(user);
  redirect("/dashboard");
}
