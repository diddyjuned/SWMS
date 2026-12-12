"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "./utils";

export interface DropdownItem {
  label: ReactNode;
  href?: string;
  onClick?: () => void;
  destructive?: boolean;
}

export interface DropdownProps {
  triggerLabel: ReactNode;
  items: DropdownItem[];
  align?: "left" | "right";
  className?: string;
}

export default function Dropdown({
  triggerLabel,
  items,
  align = "right",
  className,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onMouseDown(event: MouseEvent) {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const itemClass = (destructive?: boolean) =>
    cn(
      "flex min-h-11 items-center rounded-md px-3 text-sm font-medium",
      destructive
        ? "text-danger hover:bg-red-50 dark:hover:bg-red-950"
        : "text-foreground hover:bg-slate-100 dark:hover:bg-slate-800",
    );

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 font-medium text-foreground hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-slate-800"
      >
        {triggerLabel}
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </button>
      {open ? (
        <div
          role="menu"
          className={cn(
            "absolute top-full z-50 mt-1 min-w-48 rounded-xl border border-border bg-surface p-1.5 shadow-popover",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {items.map((item, index) =>
            item.href ? (
              <Link
                key={index}
                role="menuitem"
                href={item.href}
                onClick={() => setOpen(false)}
                className={itemClass(item.destructive)}
              >
                {item.label}
              </Link>
            ) : (
              <button
                key={index}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onClick?.();
                }}
                className={cn(itemClass(item.destructive), "w-full text-left")}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
