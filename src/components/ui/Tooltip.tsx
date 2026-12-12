import type { ReactNode } from "react";
import { cn } from "./utils";

export interface TooltipProps {
  content: string;
  side?: "top" | "bottom";
  className?: string;
  children: ReactNode;
}

export default function Tooltip({
  content,
  side = "top",
  className,
  children,
}: TooltipProps) {
  return (
    <span className={cn("group relative inline-flex", className)}>
      <span tabIndex={0} className="inline-flex">
        {children}
      </span>
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 rounded-md bg-primary px-2 py-1 text-xs font-medium whitespace-nowrap text-primary-foreground opacity-0 shadow-popover transition-opacity",
          "group-hover:opacity-100 group-focus-within:opacity-100",
          side === "top" ? "bottom-full mb-1" : "top-full mt-1",
        )}
      >
        {content}
      </span>
    </span>
  );
}
