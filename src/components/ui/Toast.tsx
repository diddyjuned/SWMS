"use client";

import { useEffect } from "react";
import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "./utils";

export type ToastVariant = "success" | "error" | "info" | "warning";

const VARIANT_STYLES: Record<ToastVariant, string> = {
  success:
    "border-green-300 bg-green-50 text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-100",
  error:
    "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100",
  warning:
    "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100",
  info: "border-border bg-surface text-foreground",
};

const VARIANT_ICONS = {
  success: CheckCircle2,
  error: TriangleAlert,
  warning: TriangleAlert,
  info: Info,
} as const;

export interface ToastProps {
  open: boolean;
  variant?: ToastVariant;
  title: string;
  message?: string;
  durationMs?: number;
  onClose?: () => void;
}

export default function Toast({
  open,
  variant = "info",
  title,
  message,
  durationMs = 5000,
  onClose,
}: ToastProps) {
  useEffect(() => {
    if (!open || !durationMs || !onClose) return;
    const timer = window.setTimeout(onClose, durationMs);
    return () => window.clearTimeout(timer);
  }, [open, durationMs, onClose]);

  if (!open) {
    return null;
  }
  const Icon = VARIANT_ICONS[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn(
        "fixed right-4 bottom-24 z-50 flex w-[calc(100vw-2rem)] max-w-sm items-start gap-3 rounded-xl border p-4 shadow-popover md:bottom-4",
        VARIANT_STYLES[variant],
      )}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {message ? <p className="mt-0.5 text-sm">{message}</p> : null}
      </div>
      {onClose ? (
        <button
          type="button"
          aria-label="Tutup pemberitahuan"
          onClick={onClose}
          className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-white/10"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
