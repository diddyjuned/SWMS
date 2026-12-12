import { Check, Clock3, X } from "lucide-react";
import Badge from "@/components/ui/Badge";

export type ApprovalBadgeStatus = "DISETUJUI" | "DITOLAK" | "MENUNGGU";

export interface ApprovalStatusBadgeProps {
  status: ApprovalBadgeStatus;
}

export default function ApprovalStatusBadge({
  status,
}: ApprovalStatusBadgeProps) {
  if (status === "DISETUJUI") {
    return (
      <Badge
        variant="success"
        icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        Disetujui
      </Badge>
    );
  }
  if (status === "DITOLAK") {
    return (
      <Badge
        variant="danger"
        icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        Ditolak
      </Badge>
    );
  }
  return (
    <Badge
      variant="warning"
      icon={<Clock3 className="h-3.5 w-3.5" aria-hidden="true" />}
    >
      Menunggu keputusan
    </Badge>
  );
}
