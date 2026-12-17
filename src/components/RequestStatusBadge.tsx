import type { PengadaanStatus, RequestStatus } from "@prisma/client";
import Badge, { type BadgeVariant } from "@/components/ui/Badge";
import { PENGADAAN_LABELS } from "@/lib/requests";

const STATUS_VARIANTS: Record<RequestStatus, BadgeVariant> = {
  DIAJUKAN: "warning",
  DISETUJUI: "success",
  DITOLAK: "danger",
  DIKELUARKAN: "info",
  SELESAI: "secondary",
};

const PENGADAAN_VARIANTS: Record<PengadaanStatus, BadgeVariant> = {
  PENGAJUAN: "warning",
  PURCHASING: "purple",
  PENGIRIMAN_KE_GUDANG: "info",
  TERSEDIA_DI_GUDANG: "success",
};

export interface RequestStatusBadgeProps {
  status: RequestStatus;
  isEmergency?: boolean;
  perluPengadaan?: boolean;
  pengadaanStatus?: PengadaanStatus | null;
}

const STATUS_LABELS: Record<RequestStatus, string> = {
  DIAJUKAN: "Order Diajukan",
  DISETUJUI: "Disetujui Kantor",
  DITOLAK: "Ditolak",
  DIKELUARKAN: "Dalam Pengiriman",
  SELESAI: "Diterima di Kapal",
};

export default function RequestStatusBadge({
  status,
  isEmergency,
  perluPengadaan,
  pengadaanStatus,
}: RequestStatusBadgeProps) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge variant={STATUS_VARIANTS[status]}>{STATUS_LABELS[status]}</Badge>
      {isEmergency ? <Badge variant="purple">Darurat</Badge> : null}
      {pengadaanStatus ? (
        <Badge variant={PENGADAAN_VARIANTS[pengadaanStatus]}>
          Pengadaan: {PENGADAAN_LABELS[pengadaanStatus]}
        </Badge>
      ) : perluPengadaan ? (
        <Badge variant="warning">Perlu Pengadaan</Badge>
      ) : null}
    </span>
  );
}
