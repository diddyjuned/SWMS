import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/components/ui/utils";

export interface DashboardStatCardProps {
  label: string;
  value: number;
  href: string;
  icon: LucideIcon;
  accent?: "danger" | "warning";
}

export default function DashboardStatCard({
  label,
  value,
  href,
  icon: Icon,
  accent,
}: DashboardStatCardProps) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-xl border bg-surface px-4 py-4 shadow-card transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        accent === "danger"
          ? "border-red-300 hover:bg-red-50 dark:border-red-800 dark:bg-red-950 dark:hover:bg-red-900/40"
          : accent === "warning"
            ? "border-amber-300 hover:bg-amber-50 dark:border-amber-800 dark:bg-amber-950 dark:hover:bg-amber-900/40"
            : "border-border hover:bg-slate-50 dark:hover:bg-slate-800",
      )}
    >
      <span className="flex items-center gap-2 text-sm text-secondary dark:text-slate-400">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {label}
      </span>
      <span
        className={cn(
          "mt-1 block text-3xl font-bold",
          accent === "danger"
            ? "text-danger dark:text-red-300"
            : accent === "warning"
              ? "text-warning dark:text-amber-300"
              : "text-foreground",
        )}
      >
        {value}
      </span>
    </Link>
  );
}
