import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./utils";

export interface PaginationProps {
  page: number;
  totalPages: number;
  hrefForPage: (page: number) => string;
  className?: string;
}

export default function Pagination({
  page,
  totalPages,
  hrefForPage,
  className,
}: PaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  const pages: (number | "ellipsis")[] = [];
  for (let candidate = 1; candidate <= totalPages; candidate += 1) {
    if (
      candidate === 1 ||
      candidate === totalPages ||
      Math.abs(candidate - page) <= 1
    ) {
      pages.push(candidate);
    } else if (pages[pages.length - 1] !== "ellipsis") {
      pages.push("ellipsis");
    }
  }

  const linkClass = (active = false) =>
    cn(
      "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm font-medium",
      active
        ? "bg-primary text-primary-foreground"
        : "border border-border bg-surface text-foreground hover:bg-slate-100 dark:hover:bg-slate-800",
    );

  return (
    <nav aria-label="Navigasi halaman" className={cn("flex flex-wrap items-center gap-2", className)}>
      {page > 1 ? (
        <Link href={hrefForPage(page - 1)} aria-label="Halaman sebelumnya" className={linkClass()}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
      ) : (
        <span aria-hidden="true" className={cn(linkClass(), "opacity-40")}>
          <ChevronLeft className="h-4 w-4" />
        </span>
      )}
      {pages.map((candidate, index) =>
        candidate === "ellipsis" ? (
          <span key={`ellipsis-${index}`} aria-hidden="true" className="px-1 text-secondary">
            …
          </span>
        ) : (
          <Link
            key={candidate}
            href={hrefForPage(candidate)}
            aria-current={candidate === page ? "page" : undefined}
            aria-label={`Halaman ${candidate}`}
            className={linkClass(candidate === page)}
          >
            {candidate}
          </Link>
        ),
      )}
      {page < totalPages ? (
        <Link href={hrefForPage(page + 1)} aria-label="Halaman berikutnya" className={linkClass()}>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      ) : (
        <span aria-hidden="true" className={cn(linkClass(), "opacity-40")}>
          <ChevronRight className="h-4 w-4" />
        </span>
      )}
    </nav>
  );
}
