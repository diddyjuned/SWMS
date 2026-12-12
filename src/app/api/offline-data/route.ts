import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { getCurrentUser } from "@/lib/auth/dal";

/**
 * GET /api/offline-data — snapshot resmi untuk cache lokal Dexie:
 * master barang, lokasi, stok ledger, dan permintaan sesuai role & kapal.
 * Pengguna terikat kapal hanya menerima data kapalnya; pengguna global
 * menerima semua kapal. Response tidak boleh di-cache oleh service worker.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Belum masuk. Silakan login terlebih dahulu." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const serverTime = new Date().toISOString();
  const kapalScope = user.kapalId ? { kapalId: user.kapalId } : {};

  const [items, locations] = await Promise.all([
    db.item.findMany({
      where: kapalScope,
      orderBy: [{ nama: "asc" }, { kode: "asc" }],
      take: 1000,
      select: {
        id: true,
        kapalId: true,
        kode: true,
        nama: true,
        spesifikasi: true,
        satuan: true,
        kategori: true,
        kodeImpa: true,
        partNumber: true,
        stokMinimum: true,
        locationId: true,
        aktif: true,
      },
    }),
    db.location.findMany({
      where: kapalScope,
      orderBy: { kode: "asc" },
      take: 500,
      select: { id: true, kapalId: true, kode: true, nama: true },
    }),
  ]);

  const stocksMap = await getStockMap(items.map((item) => item.id));
  const stocks = items.map((item) => ({
    itemId: item.id,
    stock: stocksMap.get(item.id) ?? 0,
    stokMinimum: item.stokMinimum,
    updatedAt: serverTime,
  }));

  const requestWhere =
    user.role === "PEMINTA"
      ? { pemintaId: user.id, ...kapalScope }
      : { ...kapalScope };
  const requests = await db.goodsRequest.findMany({
    where: requestWhere,
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      kapalId: true,
      clientUuid: true,
      nomor: true,
      keperluan: true,
      namaMesin: true,
      status: true,
      isEmergency: true,
      perluPengadaan: true,
      createdAt: true,
      items: {
        select: {
          itemId: true,
          jumlahDiminta: true,
          jumlahDikeluarkan: true,
        },
      },
    },
  });

  return NextResponse.json(
    {
      serverTime,
      kapalId: user.kapalId,
      items,
      locations,
      stocks,
      requests: requests.map((request) => ({
        ...request,
        createdAt: request.createdAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
