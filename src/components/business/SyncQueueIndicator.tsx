"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import Button from "@/components/ui/Button";

export interface SyncQueueIndicatorProps {
  pending: number;
  failed: number;
  conflict: number;
  syncing: boolean;
  canSync: boolean;
  onSyncNow: () => void;
}

export default function SyncQueueIndicator({
  pending,
  failed,
  conflict,
  syncing,
  canSync,
  onSyncNow,
}: SyncQueueIndicatorProps) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>
        {pending > 0
          ? `${pending} antrean menunggu sinkronisasi`
          : "Tidak ada antrean"}
        {failed > 0 ? ` · ${failed} gagal` : ""}
        {conflict > 0 ? ` · ${conflict} konflik` : ""}
      </span>
      {failed > 0 || conflict > 0 ? (
        <Link href="/sinkronisasi" className="font-semibold underline">
          Lihat gagal/konflik
        </Link>
      ) : null}
      <Button
        size="sm"
        disabled={!canSync || syncing}
        loading={syncing}
        onClick={onSyncNow}
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        {syncing ? "Menyinkronkan…" : "Sinkron Sekarang"}
      </Button>
    </span>
  );
}
