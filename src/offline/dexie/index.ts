import Dexie, { type Table } from "dexie";

export type OutboxStatus =
  | "PENDING"
  | "SYNCING"
  | "SYNCED"
  | "FAILED"
  | "CONFLICT";

export interface LocalItem {
  id: string;
  kapalId: string | null;
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
  kategori: string | null;
  kodeImpa: string | null;
  partNumber: string | null;
  fotoUrl: string | null;
  departemen: string;
  tanggalKedaluwarsa: string | null;
  stokMinimum: number;
  locationId: string | null;
  aktif: boolean;
}

export interface LocalLocation {
  id: string;
  kapalId: string | null;
  kode: string;
  nama: string;
}

export interface LocalStock {
  /** PK komposit `${kapalId}:${itemId}` (Model B: satu item, banyak saldo). */
  id: string;
  kapalId: string;
  itemId: string;
  /** Stok terakhir dari server (snapshot), termasuk waktu server-nya. */
  stock: number;
  stokMinimum: number;
  updatedAt: string;
}

export interface LocalRequestItem {
  itemId: string;
  jumlahDiminta: number;
  jumlahDikeluarkan: number;
}

export interface LocalRequest {
  /** ID server, atau client_uuid untuk permintaan lokal yang belum tersinkron. */
  id: string;
  kapalId: string | null;
  clientUuid: string;
  nomor: string | null;
  keperluan: string;
  namaMesin: string | null;
  status: string;
  isEmergency: boolean;
  perluPengadaan: boolean;
  createdAt: string;
  items: LocalRequestItem[];
}

export interface OutboxOperation {
  clientUuid: string;
  operationType: string;
  payload: Record<string, unknown>;
  dependencyId: string | null;
  schemaVersion: number;
  status: OutboxStatus;
  attemptCount: number;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
  nextAttemptAt: number | null;
  resultId: string | null;
  resultNomor: string | null;
  /** Blob foto surat untuk operasi barang masuk (belum diunggah). */
  file: Blob | null;
}

export interface SyncStateRow {
  id: string;
  lastSyncedAt: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
}

interface LegacyPendingSyncItem {
  client_uuid: string;
  created_at: number;
  payload: string;
}

/**
 * Database lokal per akun pengguna (nama database menyertakan userId),
 * sehingga outbox/cache satu akun tidak pernah tercampur akun lain di
 * perangkat yang sama. Password/session tidak pernah disimpan di sini.
 *
 * Versi 1 adalah skema stub lama (pendingSync). Versi 2 adalah skema penuh
 * offline-first; migrasi versi 1 membuang tabel legacy yang tidak terpakai.
 * Versi 3 (multi-kapal) menambah indeks kapalId pada master/permintaan
 * snapshot; baris lama terisi kapalId saat pull snapshot berikutnya, dan
 * tampilan lokal menyaring berdasarkan kapal pengguna aktif.
 * Versi 4 (Model B) memakai PK komposit `${kapalId}:${itemId}` karena satu
 * item katalog memiliki saldo terpisah di Gudang Pusat dan tiap kapal.
 * Dexie TIDAK mendukung mengganti primary key tabel yang sudah ada
 * ("Not yet support for changing primary key"), jadi tabel lama `stocks`
 * dijatuhkan dan diganti tabel baru `stocksByKapal` ber-PK `id` komposit —
 * snapshot lama memang sengaja dibuang (selalu ditarik ulang saat online),
 * antrean outbox tidak tersentuh.
 */
export class SwmsLocalDb extends Dexie {
  items!: Table<LocalItem, string>;
  locations!: Table<LocalLocation, string>;
  stocksByKapal!: Table<LocalStock, string>;
  requests!: Table<LocalRequest, string>;
  outbox!: Table<OutboxOperation, string>;
  syncState!: Table<SyncStateRow, string>;

  constructor(userId: string) {
    super(`swms-kapal-${userId}`);

    this.version(1).stores({
      pendingSync: "client_uuid, created_at",
    });

    this.version(2)
      .stores({
        pendingSync: null,
        items: "id, kode, nama",
        locations: "id, kode",
        stocks: "itemId, updatedAt",
        requests: "id, clientUuid, status, createdAt",
        outbox:
          "clientUuid, operationType, status, createdAt, nextAttemptAt",
        syncState: "id",
      })
      .upgrade(async (tx) => {
        const legacy = tx.table("pendingSync") as Table<
          LegacyPendingSyncItem,
          string
        >;
        await legacy.clear();
      });

    this.version(3).stores({
      items: "id, kode, nama, kapalId",
      locations: "id, kode, kapalId",
      requests: "id, clientUuid, status, createdAt, kapalId",
    });

    this.version(4).stores({
      stocks: null,
      stocksByKapal: "id, kapalId, itemId, updatedAt",
    });
  }
}

const dbByUser = new Map<string, SwmsLocalDb>();

export function getLocalDb(userId: string): SwmsLocalDb {
  let db = dbByUser.get(userId);
  if (!db) {
    db = new SwmsLocalDb(userId);
    dbByUser.set(userId, db);
  }
  return db;
}
