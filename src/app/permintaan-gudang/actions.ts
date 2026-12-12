"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clientUuidSchema, gudangCheckSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";

export async function checkRequestAction(formData: FormData): Promise<void> {
  const user = await requireRole("GUDANG");

  const parsedId = clientUuidSchema.safeParse(formData.get("id"));
  if (!parsedId.success) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }
  const requestId = parsedId.data;

  const parsed = gudangCheckSchema.safeParse({
    perluPengadaan:
      formData.get("perluPengadaan") === "true" ? "true" : "false",
    catatanGudang: formData.get("catatanGudang"),
  });
  if (!parsed.success) {
    redirect(`/permintaan-gudang/${requestId}?error=format`);
  }
  if (parsed.data.perluPengadaan && !parsed.data.catatanGudang) {
    redirect(`/permintaan-gudang/${requestId}?error=catatan-wajib`);
  }

  const request = await db.goodsRequest.findUnique({
    where: { id: requestId },
    select: { id: true, nomor: true, status: true, pemintaId: true },
  });
  if (!request) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }
  if (request.status !== "DIAJUKAN") {
    redirect(
      `/permintaan-gudang/${requestId}?error=status`,
    );
  }

  const catatanGudang = parsed.data.catatanGudang ?? null;
  const perluPengadaan = parsed.data.perluPengadaan;

  await db.$transaction(async (tx) => {
    await tx.goodsRequest.update({
      where: { id: requestId },
      data: { perluPengadaan, catatanGudang },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "REQUEST_GUDANG_CHECKED",
        entityType: "REQUEST",
        entityId: requestId,
        metadata: { perluPengadaan, catatanGudang },
      },
    });

    await tx.notification.create({
      data: {
        userId: request.pemintaId,
        pesan: perluPengadaan
          ? `Permintaan ${request.nomor} ditandai Perlu Pengadaan oleh gudang.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`
          : `Permintaan ${request.nomor} sudah dicek gudang.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`,
      },
    });
  });

  redirect(`/permintaan-gudang/${requestId}?sukses=diperiksa`);
}
