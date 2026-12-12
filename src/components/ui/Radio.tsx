import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "./utils";

export interface RadioProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: ReactNode;
  className?: string;
}

export default function Radio({
  label,
  className,
  id,
  ...props
}: RadioProps) {
  const input = (
    <input
      id={id}
      type="radio"
      className={cn(
        "h-5 w-5 shrink-0 accent-accent",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );

  if (!label) {
    return input;
  }

  return (
    <label
      htmlFor={id}
      className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-slate-800 dark:text-slate-100"
    >
      {input}
      <span>{label}</span>
    </label>
  );
}
