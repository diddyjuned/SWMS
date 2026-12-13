import type { RequestStatus } from "@prisma/client";
import Badge, { type BadgeVariant } from "@/components/ui/Badge";

const STATUS_VARIANTS: Record<RequestStatus, BadgeVariant> = {
  DIAJUKAN: "warning",
  DISETUJUI: "success",
  DITOLAK: "danger",
  DIKELUARKAN: "info",
  SELESAI: "secondary",
};

export interface RequestStatusBadgeProps {
  status: RequestStatus;
  isEmergency?: boolean;
  perluPengadaan?: boolean;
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
}: RequestStatusBadgeProps) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge variant={STATUS_VARIANTS[status]}>{STATUS_LABELS[status]}</Badge>
      {isEmergency ? <Badge variant="purple">Darurat</Badge> : null}
      {perluPengadaan ? <Badge variant="warning">Perlu Pengadaan</Badge> : null}
    </span>
  );
}
