import type { ReactNode } from "react";
import { cn } from "./utils";

export type BadgeVariant =
  | "primary"
  | "secondary"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "purple"
  | "outline";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  primary: "bg-primary text-primary-foreground",
  secondary:
    "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
  accent: "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
  success:
    "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  warning:
    "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  danger: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  info: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  purple:
    "bg-purple-100 text-purple-900 dark:bg-purple-950 dark:text-purple-200",
  outline:
    "border border-border bg-transparent text-secondary dark:text-slate-300",
};

export interface BadgeProps {
  variant?: BadgeVariant;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

export default function Badge({
  variant = "secondary",
  icon,
  className,
  children,
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
