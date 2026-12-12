"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";

export async function markEmergencyReviewedAction(
  formData: FormData,
): Promise<void> {
  const user = await requireRole("APPROVER", "ADMIN");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/perlu-ditinjau?error=tidak-ditemukan");
  }
  const requestId = parsedId.data;

  const request = await db.goodsRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      nomor: true,
      isEmergency: true,
      pemintaId: true,
      ditinjauPada: true,
    },
  });
  if (!request || !request.isEmergency) {
    redirect("/perlu-ditinjau?error=tidak-ditemukan");
  }
  if (request.ditinjauPada) {
    redirect(`/perlu-ditinjau/${requestId}?sukses=sudah-ditinjau`);
  }

  await db.$transaction(async (tx) => {
    await tx.goodsRequest.update({
      where: { id: requestId },
      data: { ditinjauPada: new Date(), ditinjauOlehId: user.id },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "EMERGENCY_REVIEWED",
        entityType: "REQUEST",
        entityId: requestId,
        metadata: { nomor: request.nomor },
      },
    });

    await tx.notification.create({
      data: {
        userId: request.pemintaId,
        pesan: `Barang keluar darurat ${request.nomor} telah ditinjau oleh ${user.nama}.`,
      },
    });
  });

  redirect(`/perlu-ditinjau/${requestId}?sukses=ditinjau`);
}
