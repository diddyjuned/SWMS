import { db } from "./db";
import {
  buildRequestTimeline,
  type RequestTimelineEvent,
} from "./requests";

export async function getRequestDetail(requestId: string) {
  const request = await db.goodsRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      kapalId: true,
      kapal: { select: { kode: true, nama: true } },
      nomor: true,
      keperluan: true,
      namaMesin: true,
      status: true,
      isEmergency: true,
      perluPengadaan: true,
      pengadaanStatus: true,
      nomorPo: true,
      catatanPengadaan: true,
      pengadaanDiperbaruiPada: true,
      catatanGudang: true,
      gudangCheckedAt: true,
      estimasiTersediaPada: true,
      nomorPengiriman: true,
      catatanPengiriman: true,
      dikirimPada: true,
      diterimaPada: true,
      diterimaOleh: { select: { nama: true, username: true } },
      alasanDarurat: true,
      dipakaiOleh: true,
      ditinjauPada: true,
      ditinjauOleh: { select: { nama: true, username: true } },
      createdAt: true,
      peminta: { select: { id: true, nama: true, username: true } },
      items: {
        orderBy: { item: { nama: "asc" } },
        select: {
          id: true,
          itemId: true,
          namaBebas: true,
          ukuranBebas: true,
          satuanBebas: true,
          jumlahDiminta: true,
          jumlahDikeluarkan: true,
          jumlahDiterima: true,
          item: {
            select: { id: true, kode: true, nama: true, satuan: true },
          },
        },
      },
      approvals: {
        orderBy: { waktu: "desc" },
        select: {
          id: true,
          keputusan: true,
          catatan: true,
          waktu: true,
          approver: { select: { nama: true, username: true } },
        },
      },
    },
  });
  if (!request) {
    return null;
  }

  const logs = await db.auditLog.findMany({
    where: { entityType: "REQUEST", entityId: requestId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      action: true,
      metadata: true,
      createdAt: true,
      user: { select: { nama: true } },
    },
  });

  const timeline: RequestTimelineEvent[] = buildRequestTimeline(logs, {
    createdAt: request.createdAt,
    pemintaNama: request.peminta.nama,
  });

  return { request, timeline };
}

export type RequestDetail = NonNullable<
  Awaited<ReturnType<typeof getRequestDetail>>
>["request"];

export interface RequestItemRowLike {
  id: string;
  itemId: string | null;
  namaBebas?: string | null;
  ukuranBebas?: string | null;
  satuanBebas?: string | null;
  jumlahDiminta: number;
  jumlahDikeluarkan: number;
  jumlahDiterima?: number;
  item: { id: string; kode: string; nama: string; satuan: string } | null;
}

/** Tampilan satu baris order: barang katalog atau baris bebas (Fase 4). */
export function requestItemDisplay(row: RequestItemRowLike) {
  return {
    id: row.id,
    itemId: row.itemId,
    kode: row.item?.kode ?? "—",
    nama: row.item
      ? row.item.nama
      : [row.namaBebas ?? "Barang bebas", row.ukuranBebas]
          .filter(Boolean)
          .join(" "),
    satuan: row.item?.satuan ?? row.satuanBebas ?? "pcs",
    isBebas: row.itemId === null,
  };
}
