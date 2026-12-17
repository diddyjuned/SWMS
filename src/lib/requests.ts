import type { PengadaanStatus } from "@prisma/client";

/** Label 3 tahap pengadaan + titik selesainya (arahan atasan 2026-12-14). */
export const PENGADAAN_LABELS: Record<PengadaanStatus, string> = {
  PENGAJUAN: "Pengajuan",
  PURCHASING: "Purchasing",
  PENGIRIMAN_KE_GUDANG: "Pengiriman ke Gudang",
  TERSEDIA_DI_GUDANG: "Tersedia di Gudang (Siap Dikirim)",
};

/** Urutan tahap yang boleh ditandai manual (TERSEDIA_DI_GUDANG hanya otomatis). */
export const PENGADAAN_MANUAL_STAGES: PengadaanStatus[] = [
  "PENGAJUAN",
  "PURCHASING",
  "PENGIRIMAN_KE_GUDANG",
];

/** Indeks tahap 0..3; -1 bila belum ada tahap (null). */
export function pengadaanStageIndex(
  status: PengadaanStatus | null | undefined,
): number {
  switch (status) {
    case "PENGAJUAN":
      return 0;
    case "PURCHASING":
      return 1;
    case "PENGIRIMAN_KE_GUDANG":
      return 2;
    case "TERSEDIA_DI_GUDANG":
      return 3;
    default:
      return -1;
  }
}

/**
 * Nomor permintaan berikutnya untuk satu minggu-bulan:
 * REQ-YYYYMM-0001, REQ-YYYYMM-0002, ...
 */
export function nextRequestNumber(existingNumbers: string[], date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const prefix = `REQ-${year}${month}-`;

  let max = 0;
  for (const number of existingNumbers) {
    if (!number.startsWith(prefix)) {
      continue;
    }
    const value = Number.parseInt(number.slice(prefix.length), 10);
    if (Number.isSafeInteger(value) && value > max) {
      max = value;
    }
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

export interface RequestTimelineEvent {
  id: string;
  label: string;
  detail: string | null;
  waktuLabel: string;
}

interface AuditLogLike {
  id: string;
  action: string;
  createdAt: Date;
  metadata: unknown;
  user: { nama: string } | null;
}

function formatWaktu(date: Date): string {
  return date.toISOString().slice(0, 16).replace("T", " ");
}

function metadataRecord(metadata: unknown): Record<string, unknown> {
  return typeof metadata === "object" && metadata !== null
    ? (metadata as Record<string, unknown>)
    : {};
}

/** Timeline status permintaan dibangun dari audit_logs entitas REQUEST. */
export function buildRequestTimeline(
  logs: AuditLogLike[],
  fallback: { createdAt: Date; pemintaNama: string },
): RequestTimelineEvent[] {
  const events: RequestTimelineEvent[] = [];

  for (const log of logs) {
    const meta = metadataRecord(log.metadata);
    const oleh = log.user?.nama ? ` oleh ${log.user.nama}` : "";
    const catatan =
      typeof meta.catatan === "string" && meta.catatan.trim()
        ? meta.catatan
        : null;
    const catatanGudang =
      typeof meta.catatanGudang === "string" && meta.catatanGudang.trim()
        ? meta.catatanGudang
        : null;

    switch (log.action) {
      case "REQUEST_CREATED":
        events.push({
          id: log.id,
          label: "Permintaan diajukan",
          detail: oleh ? `Diajukan${oleh}` : null,
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      case "REQUEST_GUDANG_CHECKED":
        events.push({
          id: log.id,
          label:
            meta.perluPengadaan === true
              ? "Dicek gudang — Perlu Pengadaan"
              : "Dicek gudang",
          detail: catatanGudang ?? (oleh ? `Dicek${oleh}` : null),
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      case "REQUEST_PENGADAAN_UPDATED": {
        const tahap =
          typeof meta.tahapPengadaan === "string" &&
          meta.tahapPengadaan in PENGADAAN_LABELS
            ? PENGADAAN_LABELS[meta.tahapPengadaan as PengadaanStatus]
            : "diperbarui";
        const nomorPo =
          typeof meta.nomorPo === "string" && meta.nomorPo.trim()
            ? `PO ${meta.nomorPo.trim()}`
            : null;
        const catatanPengadaan =
          typeof meta.catatanPengadaan === "string" &&
          meta.catatanPengadaan.trim()
            ? meta.catatanPengadaan.trim()
            : null;
        events.push({
          id: log.id,
          label: `Pengadaan: ${tahap}`,
          detail:
            [nomorPo, catatanPengadaan].filter(Boolean).join(" · ") ||
            (oleh ? `Ditandai${oleh}` : null),
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      }
      case "REQUEST_APPROVED":
        events.push({
          id: log.id,
          label: "Disetujui approver",
          detail: catatan ?? (oleh ? `Disetujui${oleh}` : null),
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      case "REQUEST_REJECTED":
        events.push({
          id: log.id,
          label: "Ditolak approver",
          detail: catatan ?? (oleh ? `Ditolak${oleh}` : null),
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      case "REQUEST_ISSUED":
        events.push({
          id: log.id,
          label: "Barang dikeluarkan gudang",
          detail: oleh ? `Dikeluarkan${oleh}` : null,
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      case "REQUEST_ISSUED_DIRECT":
        events.push({
          id: log.id,
          label: "Barang dikeluarkan langsung (stok rutin)",
          detail: oleh ? `Dikeluarkan langsung${oleh} tanpa approval` : null,
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      case "REQUEST_RECEIPT_CONFIRMED":
        events.push({
          id: log.id,
          label: "Diterima peminta",
          detail: oleh ? `Dikonfirmasi${oleh}` : null,
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      case "EMERGENCY_ISSUED":
        events.push({
          id: log.id,
          label: "Barang keluar darurat dicatat",
          detail:
            typeof meta.alasan === "string" && meta.alasan.trim()
              ? meta.alasan
              : oleh
                ? `Dicatat${oleh}`
                : null,
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      case "EMERGENCY_REVIEWED":
        events.push({
          id: log.id,
          label: "Sudah ditinjau",
          detail: oleh ? `Ditinjau${oleh}` : null,
          waktuLabel: formatWaktu(log.createdAt),
        });
        break;
      default:
        break;
    }
  }

  if (events.length === 0) {
    events.push({
      id: "fallback-diajukan",
      label: "Permintaan diajukan",
      detail: `Diajukan oleh ${fallback.pemintaNama}`,
      waktuLabel: formatWaktu(fallback.createdAt),
    });
  }

  return events;
}
