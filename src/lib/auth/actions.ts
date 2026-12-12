"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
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
