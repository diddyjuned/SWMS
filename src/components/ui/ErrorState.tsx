import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { cn } from "./utils";

export interface ErrorStateProps {
  title?: string;
  message: string;
  action?: ReactNode;
  className?: string;
}

export default function ErrorState({
  title = "Terjadi kesalahan",
  message,
  action,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-8 text-center dark:border-red-800 dark:bg-red-950",
        className,
      )}
    >
      <TriangleAlert
        className="h-8 w-8 text-danger"
        aria-hidden="true"
      />
      <p className="font-semibold text-red-900 dark:text-red-100">{title}</p>
      <p className="max-w-sm text-sm text-red-800 dark:text-red-200">
        {message}
      </p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
