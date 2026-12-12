"use server";

import bcrypt from "bcrypt";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { loginSchema } from "@/lib/validators";
import { roleHomePath } from "@/lib/auth";
import { setSessionCookie } from "@/lib/auth/dal";

export async function loginAction(formData: FormData): Promise<void> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    redirect("/login?error=1");
  }

  const user = await db.user.findUnique({
    where: { username: parsed.data.username },
    select: { id: true, passwordHash: true, role: true, aktif: true },
  });

  // Satu pesan generik untuk semua kegagalan agar tidak membocorkan
  // username mana yang terdaftar/aktif.
  if (!user || !user.aktif) {
    redirect("/login?error=1");
  }

  const passwordOk = await bcrypt.compare(
    parsed.data.password,
    user.passwordHash,
  );
  if (!passwordOk) {
    redirect("/login?error=1");
  }

  await setSessionCookie(user);
  redirect(roleHomePath(user.role));
}
