"use client";

import { useState } from "react";
import { Package } from "lucide-react";
import { cn } from "@/components/ui/utils";

export interface ProductImageProps {
  fotoUrl: string | null;
  /** Nama barang — dipakai sebagai teks alternatif. */
  alt: string;
  kode?: string;
  /** Kelas pembungkus (ukuran & rasio dari pemanggil). */
  className?: string;
}

/**
 * Satu-satunya komponen tampilan foto produk. Bila foto kosong atau gagal
 * dimuat (offline, cache kosong), tampilkan placeholder berikon agar tidak
 * pernah ada gambar rusak/kosong di katalog.
 */
export default function ProductImage({
  fotoUrl,
  alt,
  kode,
  className,
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-slate-100 dark:bg-slate-800",
        className,
      )}
    >
      {fotoUrl && !failed ? (
        // Foto upload pengguna ke object storage (bukan aset Next.js).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={fotoUrl}
          alt={alt}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-secondary">
          <Package className="h-8 w-8 shrink-0" aria-hidden="true" />
          {kode ? (
            <span className="max-w-full truncate font-mono text-[10px]">
              {kode}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
