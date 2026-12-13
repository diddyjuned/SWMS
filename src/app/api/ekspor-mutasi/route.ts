import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { clientUuidSchema } from "@/lib/validators";
import { getCurrentUser } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";

export const maxDuration = 60;

function csvEscape(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * Ekspor riwayat mutasi (ledger) ke CSV.
 * Query opsional: ?itemId=<uuid> untuk satu barang.
 * Hanya ADMIN & GUDANG.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Belum masuk. Silakan login terlebih dahulu." },
      { status: 401 },
    );
  }
  if (user.role !== "ADMIN" && user.role !== "GUDANG") {
    return NextResponse.json(
      { error: "Ekspor mutasi hanya untuk ADMIN dan GUDANG." },
      { status: 403 },
    );
  }

  const itemIdParam = request.nextUrl.searchParams.get("itemId");
  let itemId: string | undefined;
  if (itemIdParam) {
    const parsed = clientUuidSchema.safeParse(itemIdParam);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "itemId tidak valid." },
        { status: 400 },
      );
    }
    itemId = parsed.data;
  }

  // Cakupan ekspor: pengguna terikat hanya kapalnya sendiri, kecuali
  // GUDANG Gudang Pusat yang boleh mengekspor kapal mana pun lewat
  // filter ?kapalId= (Model B). Pengguna global bebas.
  const pusat = await getPusatKapal(db).catch(() => null);
  const isPusatGudang = Boolean(
    pusat && user.kapalId === pusat.id && user.role === "GUDANG",
  );
  let effectiveKapalId: string | undefined = user.kapalId ?? undefined;
  const kapalIdParam = request.nextUrl.searchParams.get("kapalId");
  if (kapalIdParam) {
    const parsedKapal = clientUuidSchema.safeParse(kapalIdParam);
    if (!parsedKapal.success) {
      return NextResponse.json({ error: "kapalId tidak valid." }, { status: 400 });
    }
    const allowed =
      !user.kapalId ||
      isPusatGudang ||
      parsedKapal.data === user.kapalId;
    if (!allowed) {
      return NextResponse.json(
        { error: "Tidak berhak mengekspor mutasi kapal lain." },
        { status: 403 },
      );
    }
    const target = await db.kapal.findUnique({
      where: { id: parsedKapal.data },
      select: { id: true },
    });
    if (!target) {
      return NextResponse.json({ error: "kapalId tidak ditemukan." }, { status: 400 });
    }
    effectiveKapalId = parsedKapal.data;
  }
  const movements = await db.stockMovement.findMany({
    where: {
      ...(effectiveKapalId ? { kapalId: effectiveKapalId } : {}),
      ...(itemId ? { itemId } : {}),
    },
    orderBy: { waktu: "desc" },
    take: 5000,
    select: {
      id: true,
      tipe: true,
      jumlah: true,
      refType: true,
      refId: true,
      catatan: true,
      clientUuid: true,
      waktu: true,
      item: {
        select: {
          kode: true,
          nama: true,
          satuan: true,
          kodeImpa: true,
          partNumber: true,
        },
      },
      kapal: { select: { kode: true, nama: true } },
      user: { select: { nama: true, username: true } },
    },
  });

  const refIds = [
    ...new Set(
      movements
        .map((movement) => movement.refId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [refRequests, refReceipts, refStocktakes] = refIds.length
    ? await Promise.all([
        db.goodsRequest.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomor: true },
        }),
        db.goodsReceipt.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomorSurat: true },
        }),
        db.stocktakeSession.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomor: true },
        }),
      ])
    : [[], [], []];
  const refNomor = new Map<string, string>([
    ...refRequests.map((row) => [row.id, row.nomor] as const),
    ...refReceipts.map((row) => [row.id, row.nomorSurat] as const),
    ...refStocktakes.map((row) => [row.id, row.nomor] as const),
  ]);

  const header = [
    "Waktu",
    "Kode Kapal",
    "Nama Kapal",
    "Kode Barang",
    "Nama Barang",
    "Kode IMPA",
    "Maker Part Number",
    "Tipe",
    "Jumlah",
    "Satuan",
    "Catatan",
    "Referensi Tipe",
    "Referensi ID",
    "Nomor Dokumen",
    "User",
    "Username",
    "Client UUID",
  ];

  const lines = movements.map((movement) =>
    [
      movement.waktu.toISOString(),
      movement.kapal.kode,
      movement.kapal.nama,
      movement.item.kode,
      movement.item.nama,
      movement.item.kodeImpa ?? "",
      movement.item.partNumber ?? "",
      movement.tipe,
      movement.jumlah,
      movement.item.satuan,
      movement.catatan ?? "",
      movement.refType ?? "",
      movement.refId ?? "",
      movement.refId ? (refNomor.get(movement.refId) ?? "") : "",
      movement.user.nama,
      movement.user.username,
      movement.clientUuid,
    ]
      .map(csvEscape)
      .join(","),
  );

  const csv = `\uFEFF${[header.map(csvEscape).join(","), ...lines].join("\r\n")}\r\n`;
  const filename = `riwayat-mutasi-${new Date().toISOString().slice(0, 10)}.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
