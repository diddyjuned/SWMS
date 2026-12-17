import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { getPusatKapal } from "@/lib/kapal";
import { getCurrentUser } from "@/lib/auth/dal";

/**
 * GET /api/offline-data — snapshot resmi untuk cache lokal Dexie (Model B):
 * katalog selalu milik Gudang Pusat; saldo yang dikirim adalah saldo
 * Gudang Pusat untuk petugas/gudang pusat, dan untuk PEMOHON kapal adalah
 * saldo kapalnya (`stocks`) ditambah referensi saldo pusat (`pusatStock`).
 * Response tidak boleh di-cache oleh service worker (private).
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Belum masuk. Silakan login terlebih dahulu." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let pusat;
  try {
    pusat = await getPusatKapal(db);
  } catch {
    return NextResponse.json(
      { error: "Gudang Pusat (GDG-PUSAT) belum dibuat." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const serverTime = new Date().toISOString();
  const isPemohonKapal = user.role === "PEMOHON" && user.kapalId !== pusat.id;

  const [items, locations] = await Promise.all([
    db.item.findMany({
      where: {
        kapalId: pusat.id,
        // Fase 4: seluruh katalog dikirim; departemen hanya filter tampilan.
      },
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
        fotoUrl: true,
        departemen: true,
        tanggalKedaluwarsa: true,
        stokMinimum: true,
        locationId: true,
        aktif: true,
      },
    }),
    db.location.findMany({
      where: { kapalId: pusat.id },
      orderBy: { kode: "asc" },
      take: 500,
      select: { id: true, kapalId: true, kode: true, nama: true },
    }),
  ]);

  function stockRows(
    kapalId: string,
    stocksMap: Map<string, number>,
  ) {
    return items.map((item) => ({
      id: `${kapalId}:${item.id}`,
      kapalId,
      itemId: item.id,
      stock: stocksMap.get(item.id) ?? 0,
      stokMinimum: item.stokMinimum,
      updatedAt: serverTime,
    }));
  }

  const itemIds = items.map((item) => item.id);
  let stocks: ReturnType<typeof stockRows>;
  let pusatStock: ReturnType<typeof stockRows> = [];
  if (isPemohonKapal && user.kapalId) {
    const [shipStocks, pusatStocks] = await Promise.all([
      getStockMap(itemIds, user.kapalId),
      getStockMap(itemIds, pusat.id),
    ]);
    stocks = stockRows(user.kapalId, shipStocks);
    pusatStock = stockRows(pusat.id, pusatStocks);
  } else {
    const pusatStocks = await getStockMap(itemIds, pusat.id);
    stocks = stockRows(pusat.id, pusatStocks);
  }

  const requestWhere = isPemohonKapal
    ? { kapalId: user.kapalId as string }
    : {};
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
      pengadaanStatus: true,
      nomorPo: true,
      catatanPengadaan: true,
      estimasiTersediaPada: true,
      createdAt: true,
      items: {
        select: {
          id: true,
          itemId: true,
          namaBebas: true,
          ukuranBebas: true,
          satuanBebas: true,
          jumlahDiminta: true,
          jumlahDikeluarkan: true,
          jumlahDiterima: true,
        },
      },
    },
  });

  // Fase 4: usulan internal kapal — kru hanya miliknya, koordinator seluruh
  // kapalnya. Role lain tidak menerima usulan.
  const proposals =
    user.role === "PEMOHON" && user.kapalId
      ? await db.shipProposal.findMany({
          where: {
            kapalId: user.kapalId,
            ...(user.isKoordinator ? {} : { pengusulId: user.id }),
          },
          orderBy: { createdAt: "desc" },
          take: 200,
          select: {
            id: true,
            kapalId: true,
            pengusulId: true,
            keperluan: true,
            namaMesin: true,
            status: true,
            mendesak: true,
            catatanKoordinator: true,
            finalRequestId: true,
            clientUuid: true,
            createdAt: true,
            updatedAt: true,
            items: {
              select: {
                id: true,
                itemId: true,
                namaBebas: true,
                ukuranBebas: true,
                satuanBebas: true,
                jumlah: true,
                catatan: true,
              },
            },
          },
        })
      : [];

  return NextResponse.json(
    {
      serverTime,
      kapalId: user.kapalId,
      pusatKapalId: pusat.id,
      items,
      locations,
      stocks,
      pusatStock,
      requests: requests.map((request) => ({
        ...request,
        createdAt: request.createdAt.toISOString(),
      })),
      proposals: proposals.map((proposal) => ({
        ...proposal,
        createdAt: proposal.createdAt.toISOString(),
        updatedAt: proposal.updatedAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
