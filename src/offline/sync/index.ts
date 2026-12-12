export type SyncStatus = "online" | "offline" | "syncing";

// Placeholder tahap setup. Antrean sinkronisasi (Dexie + client_uuid) dan
// pengiriman otomatis saat online dibangun pada tahap offline berikutnya.
export async function getPendingSyncCount(): Promise<number> {
  return 0;
}
