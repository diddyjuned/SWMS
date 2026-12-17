import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "./utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export default function Input({
  invalid = false,
  className,
  ...props
}: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        "min-h-12 w-full rounded-lg border bg-surface px-4 text-base text-foreground placeholder:text-secondary/70",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
        "disabled:cursor-not-allowed disabled:opacity-50",
        invalid
          ? "border-danger focus-visible:ring-danger"
          : "border-border",
        className,
      )}
      {...props}
    />
  );
}

export interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

/** Label + kontrol + hint/error yang konsisten untuk semua form. */
export function Field({ label, htmlFor, hint, error, children }: FieldProps) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={htmlFor}
        className="mb-1 block font-medium text-slate-800 dark:text-slate-100"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1 text-sm font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-sm text-secondary dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}
