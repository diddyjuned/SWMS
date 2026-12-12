"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clientUuidSchema } from "@/lib/validators";
import { getCurrentUser } from "@/lib/auth/dal";

export async function markNotificationReadAction(
  formData: FormData,
): Promise<void> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (parsedId.success) {
    await db.notification.updateMany({
      where: { id: parsedId.data, userId: user.id },
      data: { dibaca: true },
    });
  }

  redirect("/notifikasi");
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  await db.notification.updateMany({
    where: { userId: user.id, dibaca: false },
    data: { dibaca: true },
  });

  redirect("/notifikasi");
}
