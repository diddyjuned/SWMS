import { cn } from "./utils";

export type StatusIndicatorKind =
  | "online"
  | "offline"
  | "syncing"
  | "success"
  | "warning"
  | "error";

const DOT_CLASSES: Record<StatusIndicatorKind, string> = {
  online: "bg-success",
  offline: "bg-warning",
  syncing: "bg-sky-500 animate-pulse",
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-danger",
};

const DEFAULT_LABELS: Record<StatusIndicatorKind, string> = {
  online: "Online",
  offline: "Offline",
  syncing: "Menyinkronkan",
  success: "Berhasil",
  warning: "Perhatian",
  error: "Bermasalah",
};

export interface StatusIndicatorProps {
  status: StatusIndicatorKind;
  label?: string;
  className?: string;
}

export default function StatusIndicator({
  status,
  label,
  className,
}: StatusIndicatorProps) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-medium", className)}>
      <span
        aria-hidden="true"
        className={cn("h-2.5 w-2.5 shrink-0 rounded-full", DOT_CLASSES[status])}
      />
      {label ?? DEFAULT_LABELS[status]}
    </span>
  );
}
