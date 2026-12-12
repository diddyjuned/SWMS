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

export default function RequestStatusBadge({
  status,
  isEmergency,
  perluPengadaan,
}: RequestStatusBadgeProps) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge variant={STATUS_VARIANTS[status]}>{status}</Badge>
      {isEmergency ? <Badge variant="purple">Darurat</Badge> : null}
      {perluPengadaan ? <Badge variant="warning">Perlu Pengadaan</Badge> : null}
    </span>
  );
}
