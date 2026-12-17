import {
  getLocalDb,
  type OutboxOperation,
  type SwmsLocalDb,
} from "@/offline/dexie";

export interface SyncSummary {
  synced: number;
  failed: number;
  conflict: number;
  authRequired: boolean;
  skipped: boolean;
}

interface PullResponse {
  serverTime: string;
  items: {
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
  }[];
  locations: { id: string; kapalId: string | null; kode: string; nama: string }[];
  stocks: {
    id: string;
    kapalId: string;
    itemId: string;
    stock: number;
    stokMinimum: number;
    updatedAt: string;
  }[];
  /** Saldo Gudang Pusat untuk PEMINTA kapal (referensi ketersediaan order). */
  pusatStock?: {
    id: string;
    kapalId: string;
    itemId: string;
    stock: number;
    stokMinimum: number;
    updatedAt: string;
  }[];
  requests: {
    id: string;
    kapalId: string | null;
    clientUuid: string;
    nomor: string | null;
    keperluan: string;
    namaMesin: string | null;
    status: string;
    isEmergency: boolean;
    perluPengadaan: boolean;
    pengadaanStatus?: string | null;
    nomorPo?: string | null;
    catatanPengadaan?: string | null;
    estimasiTersediaPada?: string | null;
    createdAt: string;
    items: {
      id?: string;
      itemId: string | null;
      namaBebas?: string | null;
      ukuranBebas?: string | null;
      satuanBebas?: string | null;
      jumlahDiminta: number;
      jumlahDikeluarkan: number;
      jumlahDiterima?: number;
    }[];
  }[];
  proposals?: {
    id: string;
    kapalId: string | null;
    pengusulId: string;
    keperluan: string;
    namaMesin: string | null;
    status: string;
    mendesak: boolean;
    catatanKoordinator: string | null;
    finalRequestId: string | null;
    clientUuid: string;
    createdAt: string;
    updatedAt: string;
    items: {
      id: string;
      itemId: string | null;
      namaBebas: string | null;
      ukuranBebas: string | null;
      satuanBebas: string | null;
      jumlah: number;
      catatan: string | null;
    }[];
  }[];
}

const BATCH_SIZE = 5;
const activeSyncByUser = new Map<string, Promise<SyncSummary>>();

function emitChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("swms-sync-changed"));
  }
}

async function setSyncState(
  db: SwmsLocalDb,
  patch: Partial<{
    lastSyncedAt: string | null;
    lastAttemptAt: string | null;
    lastError: string | null;
  }>,
): Promise<void> {
  const existing = await db.syncState.get("current");
  await db.syncState.put({
    id: "current",
    lastSyncedAt: existing?.lastSyncedAt ?? null,
    lastAttemptAt: existing?.lastAttemptAt ?? null,
    lastError: existing?.lastError ?? null,
    ...patch,
  });
}

function backoffDelay(attemptCount: number): number {
  const base = Math.min(60_000, 1000 * 2 ** Math.max(0, attemptCount - 1));
  return base + Math.floor(Math.random() * 500);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Gagal membaca foto."));
    reader.readAsDataURL(blob);
  });
}

async function registerBackgroundSync(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncManager = (
      registration as unknown as {
        sync?: { register: (tag: string) => Promise<void> };
      }
    ).sync;
    await syncManager?.register("swms-sync");
  } catch {
    // Background Sync adalah peningkatan progresif; abaikan bila tak didukung.
  }
}

/** Simpan operasi ke outbox IndexedDB lebih dulu (tidak pernah hilang saat reload/crash). */
export async function enqueueOperation(
  userId: string,
  input: {
    operationType: string;
    payload: Record<string, unknown>;
    dependencyId?: string | null;
    schemaVersion?: number;
    file?: Blob | null;
  },
): Promise<OutboxOperation> {
  const db = getLocalDb(userId);
  const now = Date.now();
  const operation: OutboxOperation = {
    clientUuid: crypto.randomUUID(),
    operationType: input.operationType,
    payload: input.payload,
    dependencyId: input.dependencyId ?? null,
    schemaVersion: input.schemaVersion ?? 1,
    status: "PENDING",
    attemptCount: 0,
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
    nextAttemptAt: null,
    resultId: null,
    resultNomor: null,
    file: input.file ?? null,
  };
  await db.outbox.put(operation);
  emitChanged();
  return operation;
}

export async function getPendingSyncCount(userId: string): Promise<number> {
  const db = getLocalDb(userId);
  return db.outbox
    .where("status")
    .anyOf("PENDING", "SYNCING", "FAILED", "CONFLICT")
    .count();
}

const PULL_THROTTLE_MS = 5 * 60 * 1000;

/** Tarik snapshot resmi server (master, stok, permintaan) ke Dexie. */
export async function pullSnapshot(
  userId: string,
  options?: { force?: boolean },
): Promise<boolean> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return false;
  }
  const db = getLocalDb(userId);
  if (!options?.force) {
    const syncRow = await db.syncState.get("current");
    const lastSyncedMs = syncRow?.lastSyncedAt
      ? new Date(syncRow.lastSyncedAt).getTime()
      : 0;
    if (
      lastSyncedMs > 0 &&
      Date.now() - lastSyncedMs < PULL_THROTTLE_MS &&
      (await db.items.count()) > 0
    ) {
      return true;
    }
  }
  let response: Response;
  try {
    response = await fetch("/api/offline-data", { credentials: "same-origin" });
  } catch {
    return false;
  }
  if (response.status === 401) {
    await setSyncState(db, {
      lastAttemptAt: new Date().toISOString(),
      lastError: "Sesi berakhir. Masuk kembali untuk melanjutkan sinkronisasi.",
    });
    emitChanged();
    return false;
  }
  if (!response.ok) {
    return false;
  }

  const data = (await response.json()) as PullResponse;
  const localOnlyRequests = (await db.requests.toArray()).filter(
    (request) => request.nomor === null,
  );

  const incomingProposals = data.proposals ?? [];
  await db.transaction(
    "rw",
    [
      db.items,
      db.locations,
      db.stocksByKapal,
      db.requests,
      db.proposals,
      db.proposalItems,
      db.syncState,
    ],
    async () => {
      await Promise.all([
        db.items.clear(),
        db.locations.clear(),
        db.stocksByKapal.clear(),
        db.requests.clear(),
        db.proposals.clear(),
        db.proposalItems.clear(),
      ]);
      await db.items.bulkPut(data.items);
      await db.locations.bulkPut(data.locations);
      await db.stocksByKapal.bulkPut([
        ...data.stocks,
        ...(data.pusatStock ?? []),
      ]);
      await db.requests.bulkPut(data.requests);
      if (incomingProposals.length > 0) {
        await db.proposals.bulkPut(
          incomingProposals.map((proposal) => ({
            id: proposal.id,
            kapalId: proposal.kapalId,
            pengusulId: proposal.pengusulId,
            keperluan: proposal.keperluan,
            namaMesin: proposal.namaMesin,
            status: proposal.status,
            mendesak: proposal.mendesak,
            catatanKoordinator: proposal.catatanKoordinator,
            finalRequestId: proposal.finalRequestId,
            clientUuid: proposal.clientUuid,
            createdAt: proposal.createdAt,
            updatedAt: proposal.updatedAt,
          })),
        );
        await db.proposalItems.bulkPut(
          incomingProposals.flatMap((proposal) =>
            proposal.items.map((item) => ({
              ...item,
              proposalId: proposal.id,
            })),
          ),
        );
      }
      if (localOnlyRequests.length > 0) {
        await db.requests.bulkPut(localOnlyRequests);
      }
      await db.syncState.put({
        id: "current",
        lastSyncedAt: data.serverTime,
        lastAttemptAt: new Date().toISOString(),
        lastError: null,
      });
    },
  );
  emitChanged();
  return true;
}

async function resetStaleSyncing(db: SwmsLocalDb): Promise<void> {
  const staleBefore = Date.now() - 120_000;
  const stale = await db.outbox
    .where("status")
    .equals("SYNCING")
    .filter((operation) => operation.updatedAt < staleBefore)
    .toArray();
  for (const operation of stale) {
    operation.status = "PENDING";
    operation.updatedAt = Date.now();
    await db.outbox.put(operation);
  }
}

/** Kirim outbox secara berurutan (batch terbatas) lalu tarik snapshot resmi. */
export function syncNow(userId: string): Promise<SyncSummary> {
  const existing = activeSyncByUser.get(userId);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<SyncSummary> => {
    const summary: SyncSummary = {
      synced: 0,
      failed: 0,
      conflict: 0,
      authRequired: false,
      skipped: false,
    };
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      summary.skipped = true;
      return summary;
    }

    const db = getLocalDb(userId);
    await resetStaleSyncing(db);
    let hadSuccess = false;

    for (let round = 0; round < 20; round += 1) {
      const operations = await db.outbox.orderBy("createdAt").toArray();
      const byUuid = new Map(
        operations.map((operation) => [operation.clientUuid, operation]),
      );
      const now = Date.now();
      const eligible: OutboxOperation[] = [];

      for (const operation of operations) {
        if (operation.status === "SYNCED") continue;
        if (operation.status === "CONFLICT" || operation.status === "FAILED") {
          continue;
        }
        if (
          operation.status === "PENDING" &&
          operation.nextAttemptAt !== null &&
          operation.nextAttemptAt > now
        ) {
          continue;
        }
        if (operation.dependencyId) {
          const dependency = byUuid.get(operation.dependencyId);
          if (dependency && dependency.status !== "SYNCED") {
            if (
              dependency.status === "FAILED" ||
              dependency.status === "CONFLICT"
            ) {
              operation.status = "CONFLICT";
              operation.errorMessage =
                "Operasi prasyarat gagal atau konflik, operasi ini tidak dikirim.";
              operation.updatedAt = Date.now();
              await db.outbox.put(operation);
              summary.conflict += 1;
            }
            continue;
          }
        }
        eligible.push(operation);
      }

      if (eligible.length === 0) {
        break;
      }
      const batch = eligible.slice(0, BATCH_SIZE);

      for (const operation of batch) {
        operation.status = "SYNCING";
        operation.updatedAt = Date.now();
        await db.outbox.put(operation);
      }
      emitChanged();

      const wireOperations: Record<string, unknown>[] = [];
      for (const operation of batch) {
        const payload: Record<string, unknown> = { ...operation.payload };
        if (operation.file) {
          try {
            payload.foto_data_url = await blobToDataUrl(operation.file);
          } catch {
            operation.status = "FAILED";
            operation.errorMessage = "Foto tidak dapat dibaca untuk dikirim.";
            operation.updatedAt = Date.now();
            await db.outbox.put(operation);
            summary.failed += 1;
            continue;
          }
        }
        wireOperations.push({
          client_uuid: operation.clientUuid,
          operation_type: operation.operationType,
          payload,
          dependency_id: operation.dependencyId,
          schema_version: operation.schemaVersion,
        });
      }
      const sentOperations = batch.filter((operation) =>
        wireOperations.some(
          (wire) => wire.client_uuid === operation.clientUuid,
        ),
      );

      let response: Response;
      try {
        response = await fetch("/api/sync", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ operations: wireOperations }),
        });
      } catch {
        const retryAt = Date.now();
        for (const operation of sentOperations) {
          operation.attemptCount += 1;
          operation.status = "PENDING";
          operation.errorMessage =
            "Koneksi terputus. Akan dicoba lagi otomatis.";
          operation.nextAttemptAt = retryAt + backoffDelay(operation.attemptCount);
          operation.updatedAt = Date.now();
          await db.outbox.put(operation);
        }
        await setSyncState(db, {
          lastAttemptAt: new Date().toISOString(),
          lastError: "Koneksi terputus saat sinkronisasi.",
        });
        emitChanged();
        await registerBackgroundSync();
        break;
      }

      if (response.status === 401) {
        for (const operation of sentOperations) {
          operation.status = "PENDING";
          operation.errorMessage =
            "Sesi berakhir. Masuk kembali menggunakan akun yang sama.";
          operation.updatedAt = Date.now();
          await db.outbox.put(operation);
        }
        await setSyncState(db, {
          lastAttemptAt: new Date().toISOString(),
          lastError: "Sesi berakhir. Masuk kembali untuk melanjutkan sinkronisasi.",
        });
        emitChanged();
        summary.authRequired = true;
        break;
      }

      if (!response.ok) {
        const retryAt = Date.now();
        for (const operation of sentOperations) {
          operation.attemptCount += 1;
          operation.status = "PENDING";
          operation.errorMessage = `Server error ${response.status}. Akan dicoba lagi otomatis.`;
          operation.nextAttemptAt = retryAt + backoffDelay(operation.attemptCount);
          operation.updatedAt = Date.now();
          await db.outbox.put(operation);
        }
        await setSyncState(db, {
          lastAttemptAt: new Date().toISOString(),
          lastError: `Server error ${response.status} saat sinkronisasi.`,
        });
        emitChanged();
        break;
      }

      const data = (await response.json()) as {
        serverTime?: string;
        results?: {
          client_uuid: string;
          status: "SUCCESS" | "CONFLICT" | "FAILED" | "AUTH_REQUIRED";
          message?: string;
          entity_id?: string | null;
          nomor?: string | null;
        }[];
      };

      for (const operation of sentOperations) {
        const result = data.results?.find(
          (row) => row.client_uuid === operation.clientUuid,
        );
        operation.attemptCount += 1;
        operation.updatedAt = Date.now();
        operation.nextAttemptAt = null;
        if (!result) {
          operation.status = "FAILED";
          operation.errorMessage = "Server tidak mengembalikan hasil operasi ini.";
          summary.failed += 1;
        } else if (result.status === "SUCCESS") {
          operation.status = "SYNCED";
          operation.resultId = result.entity_id ?? null;
          operation.resultNomor = result.nomor ?? null;
          operation.errorMessage = null;
          if (operation.file) {
            operation.file = null;
          }
          summary.synced += 1;
          hadSuccess = true;
        } else if (result.status === "CONFLICT") {
          operation.status = "CONFLICT";
          operation.errorMessage =
            result.message ?? "Konflik dengan data server.";
          summary.conflict += 1;
        } else if (result.status === "AUTH_REQUIRED") {
          operation.status = "PENDING";
          operation.errorMessage =
            "Sesi berakhir. Masuk kembali menggunakan akun yang sama.";
          summary.authRequired = true;
        } else {
          operation.status = "FAILED";
          operation.errorMessage = result.message ?? "Gagal diproses server.";
          summary.failed += 1;
        }
        await db.outbox.put(operation);
      }

      await setSyncState(db, {
        lastAttemptAt: new Date().toISOString(),
        lastSyncedAt: data.serverTime ?? undefined,
        lastError:
          summary.conflict > 0 || summary.failed > 0
            ? `${summary.conflict} konflik, ${summary.failed} gagal pada sinkronisasi terakhir.`
            : null,
      });
      emitChanged();

      if (summary.authRequired) {
        break;
      }
    }

    if (hadSuccess) {
      await pullSnapshot(userId, { force: true });
      await db.outbox.where("status").equals("SYNCED").delete();
      emitChanged();
    }

    return summary;
  })();

  activeSyncByUser.set(userId, promise);
  promise.finally(() => {
    activeSyncByUser.delete(userId);
  });
  return promise;
}
