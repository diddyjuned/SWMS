import type { PengadaanStatus } from "@prisma/client";
import { Check } from "lucide-react";
import { PENGADAAN_LABELS, pengadaanStageIndex } from "@/lib/requests";
import { cn } from "@/components/ui/utils";

export interface PengadaanProgressProps {
  pengadaanStatus?: PengadaanStatus | null;
  perluPengadaan?: boolean;
  nomorPo?: string | null;
  catatanPengadaan?: string | null;
  estimasiTersediaPada?: Date | string | null;
}

const STEPS: PengadaanStatus[] = [
  "PENGAJUAN",
  "PURCHASING",
  "PENGIRIMAN_KE_GUDANG",
  "TERSEDIA_DI_GUDANG",
];

/**
 * Stepper 3 tahap pengadaan (Pengajuan -> Purchasing -> Pengiriman ke
 * Gudang) plus titik selesai "Tersedia di Gudang". Order lama bertanda
 * Perlu Pengadaan tanpa sub-status dianggap berada di tahap Pengajuan.
 * Read-only — perubahan tahap lewat PengadaanUpdateForm / Barang Masuk.
 */
export default function PengadaanProgress({
  pengadaanStatus,
  perluPengadaan,
  nomorPo,
  catatanPengadaan,
  estimasiTersediaPada,
}: PengadaanProgressProps) {
  const effective: PengadaanStatus | null =
    pengadaanStatus ?? (perluPengadaan ? "PENGAJUAN" : null);
  if (!effective) return null;
  const currentIndex = pengadaanStageIndex(effective);
  const estimasiLabel = estimasiTersediaPada
    ? estimasiTersediaPada instanceof Date
      ? estimasiTersediaPada.toISOString().slice(0, 10)
      : estimasiTersediaPada.slice(0, 10)
    : null;

  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-2 sm:flex-row sm:items-start" aria-label="Tahap pengadaan">
        {STEPS.map((step, index) => {
          const done = index < currentIndex;
          const current = index === currentIndex;
          return (
            <li
              key={step}
              aria-current={current ? "step" : undefined}
              className="flex flex-1 items-center gap-2 sm:flex-col sm:items-start"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  done && "bg-emerald-600 text-white",
                  current && "bg-primary text-primary-foreground",
                  !done && !current && "bg-slate-200 text-secondary dark:bg-slate-800 dark:text-slate-400",
                )}
              >
                {done ? <Check className="h-4 w-4" /> : index + 1}
              </span>
              <span
                className={cn(
                  "text-sm",
                  current
                    ? "font-semibold text-foreground"
                    : "text-secondary dark:text-slate-400",
                )}
              >
                {index < 3 ? `${index + 1}. ` : ""}
                {PENGADAAN_LABELS[step]}
              </span>
            </li>
          );
        })}
      </ol>
      {nomorPo || catatanPengadaan || estimasiLabel ? (
        <dl className="grid gap-1 text-sm sm:grid-cols-3">
          {nomorPo ? (
            <div>
              <dt className="text-xs font-medium text-secondary dark:text-slate-400">Nomor PO</dt>
              <dd className="font-medium text-foreground">{nomorPo}</dd>
            </div>
          ) : null}
          {estimasiLabel ? (
            <div>
              <dt className="text-xs font-medium text-secondary dark:text-slate-400">Estimasi tersedia</dt>
              <dd className="font-medium text-foreground">{estimasiLabel}</dd>
            </div>
          ) : null}
          {catatanPengadaan ? (
            <div>
              <dt className="text-xs font-medium text-secondary dark:text-slate-400">Catatan pengadaan</dt>
              <dd className="text-foreground">{catatanPengadaan}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}
