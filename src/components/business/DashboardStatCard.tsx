import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/components/ui/utils";

export interface DashboardStatCardProps {
  label: string;
  value: number;
  href: string;
  icon: LucideIcon;
  accent?: "danger" | "warning" | "accent";
  hint?: string;
}

export default function DashboardStatCard({
  label,
  value,
  href,
  icon: Icon,
  accent,
  hint,
}: DashboardStatCardProps) {
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex flex-col justify-between rounded-xl border bg-surface p-4 sm:p-5 shadow-card transition-all",
        "hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        accent === "danger"
          ? "border-red-200 hover:border-red-300 dark:border-red-900/80 dark:bg-red-950/30"
          : accent === "warning"
            ? "border-amber-200 hover:border-amber-300 dark:border-amber-900/80 dark:bg-amber-950/30"
            : "border-border hover:border-accent/40",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-xs leading-tight font-semibold tracking-wide text-secondary uppercase dark:text-slate-400">
          {label}
        </span>
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
            accent === "danger"
              ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
              : accent === "warning"
                ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                : accent === "accent"
                  ? "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
                  : "bg-slate-100 text-slate-700 group-hover:bg-teal-50 group-hover:text-teal-700 dark:bg-slate-800 dark:text-slate-300",
          )}
        >
          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-3">
        <span
          className={cn(
            "block text-3xl font-bold tracking-tight tabular-nums",
            accent === "danger"
              ? "text-danger dark:text-red-300"
              : accent === "warning"
                ? "text-warning dark:text-amber-300"
                : "text-foreground",
          )}
        >
          {value}
        </span>
        {hint ? (
          <span className="mt-1 block text-xs text-secondary dark:text-slate-400">
            {hint}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
