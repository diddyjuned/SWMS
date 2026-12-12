import type { RequestStatus } from "@prisma/client";

const STATUS_STYLES: Record<RequestStatus, string> = {
  DIAJUKAN: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  DISETUJUI: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  DITOLAK: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  DIKELUARKAN: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  SELESAI: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
};

interface RequestStatusBadgeProps {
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
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}
      >
        {status}
      </span>
      {isEmergency ? (
        <span className="rounded-full bg-purple-100 px-2 py-0.5 text-xs font-semibold text-purple-900 dark:bg-purple-950 dark:text-purple-200">
          Darurat
        </span>
      ) : null}
      {perluPengadaan ? (
        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-900 dark:bg-orange-950 dark:text-orange-200">
          Perlu Pengadaan
        </span>
      ) : null}
    </span>
  );
}
