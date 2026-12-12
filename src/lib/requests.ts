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
