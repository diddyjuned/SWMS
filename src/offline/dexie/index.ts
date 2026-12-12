import Dexie, { type Table } from "dexie";

export const LOCAL_DB_NAME = "swms-kapal";

export interface PendingSyncItem {
  client_uuid: string;
  created_at: number;
  /** Payload aksi yang menunggu dikirim ke server saat online. */
  payload: string;
}

// Database lokal IndexedDB. Instans dan penggunaannya dibangun pada tahap
// offline/sinkronisasi berikutnya.
export class SwmsLocalDb extends Dexie {
  pendingSync!: Table<PendingSyncItem, string>;

  constructor() {
    super(LOCAL_DB_NAME);
    this.version(1).stores({
      pendingSync: "client_uuid, created_at",
    });
  }
}
