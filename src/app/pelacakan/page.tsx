import { Suspense } from "react";
import Link from "next/link";
import { MovementType, type Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getStockMap, movementRefLabel } from "@/lib/stock";
import { getCurrentUser } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";
import type { Role } from "@/lib/auth";
import {
  getRequestDetail,
  requestItemDisplay,
} from "@/lib/requestDetail";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import AuditTimeline, {
  type AuditTimelineEvent,
} from "@/components/business/AuditTimeline";
import { Search } from "lucide-react";
import { inputClass } from "@/components/uiClasses";
import Card, { CardContent } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import Alert from "@/components/ui/Alert";

type PageProps = {
  searchParams: Promise<{ q?: string | string[] }>;
};

function formatWaktu(date: Date): string {
  return date.toISOString().slice(0, 16).replace("T", " ");
}

function signedAmount(tipe: MovementType, jumlah: number): string {
  if (tipe === MovementType.KELUAR) return `-${jumlah}`;
  return jumlah >= 0 ? `+${jumlah}` : `${jumlah}`;
}

function requestHref(role: Role, id: string): string | null {
  switch (role) {
    case "PEMOHON":
      return `/permintaan/${id}`;
    case "GUDANG":
      return `/permintaan-gudang/${id}`;
    case "APPROVER":
      return `/persetujuan/${id}`;
    case "ADMIN":
      return null;
  }
}

export default function PelacakanPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <PelacakanContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PelacakanContent({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) {
    return null;
  }

  const params = await searchParams;
  const q =
    typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";

  // Model B: katalog selalu milik Gudang Pusat; saldo & mutasi yang
  // ditampilkan mengikuti konteks actor (kapal pemohon / pusat lainnya).
  // Surat barang masuk disembunyikan dari PEMOHON.
  const pusat = await getPusatKapal(db);
  const isPemohon = user.role === "PEMOHON";
  const stockKapalId = isPemohon ? (user.kapalId as string) : pusat.id;
  const requestWhere: Prisma.GoodsRequestWhereInput = {
    nomor: { contains: q, mode: "insensitive" },
    ...(isPemohon ? { kapalId: user.kapalId as string } : {}),
  };
  // PEMOHON tidak mengquery surat masuk sama sekali (disembunyikan);
  // jangan pakai filter id mustahil — Prisma menolak UUID tidak valid.

  const [itemResults, requestResults, receiptResults] = q
    ? await Promise.all([
        db.item.findMany({
          where: {
            kapalId: pusat.id,
            OR: [
              { kode: { contains: q, mode: "insensitive" } },
              { nama: { contains: q, mode: "insensitive" } },
              { spesifikasi: { contains: q, mode: "insensitive" } },
              { kodeImpa: { contains: q, mode: "insensitive" } },
              { partNumber: { contains: q, mode: "insensitive" } },
            ],
          },
          orderBy: [{ nama: "asc" }, { kode: "asc" }],
          take: 10,
          select: {
            id: true,
            kode: true,
            nama: true,
            spesifikasi: true,
            satuan: true,
            kodeImpa: true,
            partNumber: true,
            fotoUrl: true,
            stokMinimum: true,
            aktif: true,
            location: { select: { kode: true, nama: true } },
            kapal: { select: { kode: true } },
          },
        }),
        db.goodsRequest.findMany({
          where: requestWhere,
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            nomor: true,
            keperluan: true,
            namaMesin: true,
            status: true,
            isEmergency: true,
            perluPengadaan: true,
            pengadaanStatus: true,
            createdAt: true,
            kapal: { select: { kode: true } },
            pemohon: { select: { nama: true, username: true } },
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
                item: { select: { id: true, kode: true, nama: true, satuan: true } },
              },
            },
          },
        }),
        isPemohon
          ? Promise.resolve([])
          : db.goodsReceipt.findMany({
          where: {
            nomorSurat: { contains: q, mode: "insensitive" },
            kapalId: pusat.id,
          },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            nomorSurat: true,
            tanggal: true,
            pengirim: true,
            fotoUrl: true,
            createdAt: true,
            kapal: { select: { kode: true } },
            creator: { select: { nama: true, username: true } },
            items: {
              select: {
                jumlah: true,
                item: { select: { kode: true, nama: true, satuan: true } },
              },
            },
          },
        }),
      ])
    : [[], [], []];

  const stocks = await getStockMap(
    itemResults.map((item) => item.id),
    stockKapalId,
  );

  const movements = itemResults.length
    ? await db.stockMovement.findMany({
        where: {
          itemId: { in: itemResults.map((item) => item.id) },
          kapalId: stockKapalId,
        },
        orderBy: { waktu: "desc" },
        take: 100,
        select: {
          id: true,
          itemId: true,
          tipe: true,
          jumlah: true,
          refType: true,
          refId: true,
          waktu: true,
          user: { select: { nama: true } },
        },
      })
    : [];
  const movementsByItem = new Map<string, typeof movements>();
  for (const movement of movements) {
    const list = movementsByItem.get(movement.itemId) ?? [];
    if (list.length < 10) list.push(movement);
    movementsByItem.set(movement.itemId, list);
  }

  const refIds = [
    ...new Set(
      movements
        .map((movement) => movement.refId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [refRequests, refReceipts] = refIds.length
    ? await Promise.all([
        db.goodsRequest.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomor: true },
        }),
        db.goodsReceipt.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomorSurat: true },
        }),
      ])
    : [[], []];
  const refNomor = new Map<string, string>([
    ...refRequests.map((row) => [row.id, row.nomor] as const),
    ...refReceipts.map((row) => [row.id, row.nomorSurat] as const),
  ]);

  // Timeline dokumen: nomor yang persis sama, atau satu-satunya hasil.
  const exactRequest =
    requestResults.find(
      (row) => row.nomor.toLowerCase() === q.toLowerCase(),
    ) ??
    (requestResults.length === 1 ? requestResults[0] : null);
  const exactRequestDetail = exactRequest
    ? await getRequestDetail(exactRequest.id)
    : null;

  const exactReceipt =
    receiptResults.find(
      (row) => row.nomorSurat.toLowerCase() === q.toLowerCase(),
    ) ??
    (receiptResults.length === 1 ? receiptResults[0] : null);
  let receiptTimeline: AuditTimelineEvent[] = [];
  if (exactReceipt) {
    const [logs, receiptMovements] = await Promise.all([
      db.auditLog.findMany({
        where: {
          entityType: "GOODS_RECEIPT",
          entityId: exactReceipt.id,
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          action: true,
          createdAt: true,
          user: { select: { nama: true } },
        },
      }),
      db.stockMovement.findMany({
        where: { refId: exactReceipt.id },
        orderBy: { waktu: "asc" },
        select: {
          id: true,
          tipe: true,
          jumlah: true,
          waktu: true,
          item: { select: { kode: true, nama: true, satuan: true } },
          user: { select: { nama: true } },
        },
      }),
    ]);
    const combined = [
      ...logs
        .filter((log) => log.action === "GOODS_RECEIPT_CREATED")
        .map((log) => ({
          id: log.id,
          sortTime: log.createdAt.getTime(),
          label: "Barang masuk dicatat",
          detail: log.user ? `Dicatat oleh ${log.user.nama}` : null,
          waktuLabel: formatWaktu(log.createdAt),
        })),
      ...receiptMovements.map((movement) => ({
        id: movement.id,
        sortTime: movement.waktu.getTime(),
        label: "Stok masuk",
        detail: `${signedAmount(movement.tipe, movement.jumlah)} ${movement.item.satuan} ${movement.item.nama} (${movement.item.kode}) oleh ${movement.user.nama}`,
        waktuLabel: formatWaktu(movement.waktu),
      })),
    ].sort((a, b) => a.sortTime - b.sortTime);
    receiptTimeline = combined.map((event) => ({
      id: event.id,
      label: event.label,
      detail: event.detail,
      waktuLabel: event.waktuLabel,
    }));
  }

  const canSeeItemDetail = user.role === "ADMIN" || user.role === "GUDANG";
  const nothingFound =
    q &&
    itemResults.length === 0 &&
    requestResults.length === 0 &&
    receiptResults.length === 0;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Pelacakan Dokumen & Barang
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Cari nomor permintaan, nomor surat masuk, nama barang, kode IMPA,
          atau part number untuk melihat timeline dan rak Gudang Pusat.
        </p>
      </div>

      <Card>
        <CardContent className="p-5">
          <form method="get" action="/pelacakan" className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="q" className="mb-1.5 block text-sm font-medium text-foreground">
                Kata kunci pencarian
              </label>
              <input
                id="q"
                name="q"
                type="search"
                defaultValue={q}
                placeholder="Contoh: REQ-202612-0001, BM-2026-0001, Flow Control, atau IMPA"
                className={inputClass}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                Cari
              </button>
              <Link
                href="/pelacakan"
                className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Atur ulang
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {!q ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Search}
              title="Mulai melacak barang atau dokumen"
              description="Masukkan nomor permintaan (REQ-…), nomor surat masuk (BM-…), atau nama/kode barang di atas."
            />
          </CardContent>
        </Card>
      ) : nothingFound ? (
        <Alert variant="warning" className="break-words">
          Tidak ditemukan dokumen atau barang untuk “{q}”.
        </Alert>
      ) : (
        <>
          {exactRequestDetail ? (
            <section aria-labelledby="timeline-dokumen" className="flex flex-col gap-3">
              <h2 id="timeline-dokumen" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                Timeline Permintaan {exactRequestDetail.request.nomor}
              </h2>
              <RequestItemsTable
                showIssued
                canOpenItemDetail={user.role === "ADMIN" || user.role === "GUDANG"}
                items={exactRequestDetail.request.items.map((row) => ({
                  ...requestItemDisplay(row),
                  jumlahDiminta: row.jumlahDiminta,
                  jumlahDikeluarkan: row.jumlahDikeluarkan,
                }))}
              />
              <AuditTimeline events={exactRequestDetail.timeline} />
            </section>
          ) : null}

          {exactReceipt && receiptTimeline.length > 0 ? (
            <section aria-labelledby="timeline-surat" className="flex flex-col gap-3">
              <h2 id="timeline-surat" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                Timeline Surat {exactReceipt.nomorSurat}
              </h2>
              <AuditTimeline events={receiptTimeline} />
            </section>
          ) : null}

          {requestResults.length > 0 ? (
            <section aria-labelledby="hasil-permintaan" className="flex flex-col gap-3">
              <h2 id="hasil-permintaan" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                Dokumen Permintaan ({requestResults.length})
              </h2>
              <ul className="flex flex-col gap-3">
                {requestResults.map((request) => {
                  const href = requestHref(user.role, request.id);
                  return (
                    <li
                      key={request.id}
                      className="rounded-xl border border-slate-200 px-4 py-3 break-words dark:border-slate-800"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {href ? (
                          <Link href={href} className="font-semibold text-slate-900 hover:underline dark:text-slate-50">
                            {request.nomor}
                          </Link>
                        ) : (
                          <span className="font-semibold text-slate-900 dark:text-slate-50">
                            {request.nomor}
                          </span>
                        )}
                        <RequestStatusBadge
                          status={request.status}
                          isEmergency={request.isEmergency}
                          perluPengadaan={request.perluPengadaan}
                          pengadaanStatus={request.pengadaanStatus}
                        />
                      </div>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                        {request.keperluan}
                        {request.namaMesin ? ` · Mesin: ${request.namaMesin}` : ""}
                      </p>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        {formatWaktu(request.createdAt)}
                        {!user.kapalId ? ` · ${request.kapal.kode}` : ""} · Pemohon:{" "}
                        {request.pemohon.nama} ({request.pemohon.username}) ·{" "}
                        {request.items
                          .map((row) => {
                            const display = requestItemDisplay(row);
                            return `${display.nama} x${row.jumlahDiminta} ${display.satuan}`;
                          })
                          .join(", ")}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {receiptResults.length > 0 ? (
            <section aria-labelledby="hasil-surat" className="flex flex-col gap-3">
              <h2 id="hasil-surat" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                Surat Barang Masuk ({receiptResults.length})
              </h2>
              <ul className="flex flex-col gap-3">
                {receiptResults.map((receipt) => (
                  <li
                    key={receipt.id}
                    className="rounded-xl border border-slate-200 px-4 py-3 break-words dark:border-slate-800"
                  >
                    {user.role === "GUDANG" ? (
                      <Link
                        href={`/barang-masuk/${receipt.id}`}
                        className="font-semibold text-slate-900 hover:underline dark:text-slate-50"
                      >
                        {receipt.nomorSurat}
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-900 dark:text-slate-50">
                        {receipt.nomorSurat}
                      </span>
                    )}
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {receipt.tanggal.toISOString().slice(0, 10)}
                      {!user.kapalId ? ` · ${receipt.kapal.kode}` : ""} · Pengirim:{" "}
                      {receipt.pengirim} · oleh {receipt.creator.nama}
                      {receipt.fotoUrl ? " · ada foto surat" : ""}
                    </p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      {receipt.items
                        .map(
                          (row) =>
                            `${row.item.nama} x${row.jumlah} ${row.item.satuan}`,
                        )
                        .join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {itemResults.length > 0 ? (
            <section aria-labelledby="hasil-barang" className="flex flex-col gap-3">
              <h2 id="hasil-barang" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                Barang ({itemResults.length})
              </h2>
              <ul className="flex flex-col gap-3">
                {itemResults.map((item) => {
                  const stock = stocks.get(item.id) ?? 0;
                  const itemMovements = movementsByItem.get(item.id) ?? [];
                  return (
                    <li
                      key={item.id}
                      className="rounded-xl border border-slate-200 px-4 py-3 break-words dark:border-slate-800"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-50">
                          {item.nama}
                        </span>
                        <span className="text-sm text-slate-500 dark:text-slate-400">
                          {item.kode}
                          {!user.kapalId ? ` · ${item.kapal.kode}` : ""}
                          {item.kodeImpa ? ` · IMPA ${item.kodeImpa}` : ""}
                          {item.partNumber ? ` · PN ${item.partNumber}` : ""}
                        </span>
                        {!item.aktif ? (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            Nonaktif
                          </span>
                        ) : null}
                        {stock < item.stokMinimum ? (
                          <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                            Di bawah stok minimum
                          </span>
                        ) : null}
                      </div>
                      {item.spesifikasi ? (
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                          {item.spesifikasi}
                        </p>
                      ) : null}
                      <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                        Rak Gudang Pusat:{" "}
                        <strong>
                          {item.location
                            ? `${item.location.kode} (${item.location.nama})`
                            : "Tanpa lokasi"}
                        </strong>{" "}
                        · Stok: <strong>{stock} {item.satuan}</strong> · minimum{" "}
                        {item.stokMinimum} {item.satuan}
                      </p>
                      {canSeeItemDetail ? (
                        <p className="mt-1">
                          <Link
                            href={`/barang/${item.id}`}
                            className="text-sm font-medium text-slate-700 underline dark:text-slate-200"
                          >
                            Buka detail barang
                          </Link>
                        </p>
                      ) : null}
                      {itemMovements.length > 0 ? (
                        <div className="mt-3">
                          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                            Mutasi terbaru
                          </p>
                          <ul className="mt-1 flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
                            {itemMovements.map((movement) => (
                              <li key={movement.id}>
                                {formatWaktu(movement.waktu)} ·{" "}
                                {signedAmount(movement.tipe, movement.jumlah)}{" "}
                                {item.satuan} · {movement.tipe}
                                {movement.refId
                                  ? ` · ${refNomor.get(movement.refId) ?? movementRefLabel(movement.refType)}`
                                  : movementRefLabel(movement.refType)
                                    ? ` · ${movementRefLabel(movement.refType)}`
                                    : ""}
                                {` · oleh ${movement.user.nama}`}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                          Belum ada mutasi.
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </main>
  );
}
