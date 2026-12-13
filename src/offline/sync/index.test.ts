import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, test, vi } from "vitest";
import { getLocalDb } from "@/offline/dexie";
import {
  enqueueOperation,
  getPendingSyncCount,
  syncNow,
} from "./index";

const originalFetch = globalThis.fetch;
const originalOnLine = Object.getOwnPropertyDescriptor(
  window.navigator,
  "onLine",
);

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    get: () => value,
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalOnLine) {
    Object.defineProperty(window.navigator, "onLine", originalOnLine);
  } else {
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      get: () => true,
    });
  }
  vi.restoreAllMocks();
});

describe("outbox Dexie", () => {
  test("operasi tersimpan terpisah per akun pengguna", async () => {
    const userA = `user-a-${crypto.randomUUID()}`;
    const userB = `user-b-${crypto.randomUUID()}`;

    await enqueueOperation(userA, {
      operationType: "REQUEST_CREATE",
      payload: { keperluan: "uji", items: [] },
    });

    expect(await getPendingSyncCount(userA)).toBe(1);
    expect(await getPendingSyncCount(userB)).toBe(0);
  });

  test("saat offline sinkronisasi dilewati dan antrean tetap ada", async () => {
    const userId = `offline-${crypto.randomUUID()}`;
    setOnline(false);
    await enqueueOperation(userId, {
      operationType: "REQUEST_CREATE",
      payload: { keperluan: "uji", items: [] },
    });

    const summary = await syncNow(userId);

    expect(summary.skipped).toBe(true);
    expect(await getPendingSyncCount(userId)).toBe(1);
  });

  test("hasil SUCCESS dibersihkan setelah pull snapshot server", async () => {
    setOnline(true);
    const userId = `sukses-${crypto.randomUUID()}`;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        operations?: { client_uuid: string }[];
      };
      if (url.includes("/api/sync")) {
        return new Response(
          JSON.stringify({
            serverTime: new Date().toISOString(),
            results: (body.operations ?? []).map((op) => ({
              client_uuid: op.client_uuid,
              operation_type: "REQUEST_CREATE",
              status: "SUCCESS",
              message: "berhasil",
              entity_type: "REQUEST",
              entity_id: "req-1",
              nomor: "REQ-202612-0001",
            })),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          serverTime: new Date().toISOString(),
          items: [],
          locations: [],
          stocks: [],
          requests: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await enqueueOperation(userId, {
      operationType: "REQUEST_CREATE",
      payload: { keperluan: "uji", items: [] },
    });
    const summary = await syncNow(userId);

    expect(summary.synced).toBe(1);
    expect(await getPendingSyncCount(userId)).toBe(0);
    const db = getLocalDb(userId);
    expect(await db.outbox.count()).toBe(0);
    expect((await db.syncState.get("current"))?.lastSyncedAt).toBeTruthy();
  });

  test("hasil CONFLICT dipertahankan dan tidak dikirim ulang otomatis", async () => {
    setOnline(true);
    const userId = `konflik-${crypto.randomUUID()}`;
    let syncCalls = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/sync")) {
        syncCalls += 1;
        return new Response(
          JSON.stringify({
            serverTime: new Date().toISOString(),
            results: [
              {
                client_uuid: "00000000-0000-4000-8000-000000000001",
                operation_type: "REQUEST_ISSUE",
                status: "CONFLICT",
                message: "Stok kurang.",
                entity_type: null,
                entity_id: null,
                nomor: null,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          serverTime: new Date().toISOString(),
          items: [],
          locations: [],
          stocks: [],
          requests: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const operation = await enqueueOperation(userId, {
      operationType: "REQUEST_ISSUE",
      payload: { request_id: crypto.randomUUID(), items: [] },
    });
    // Samakan uuid hasil mock dengan uuid operasi agar engine mencocokkannya.
    const db = getLocalDb(userId);
    await db.outbox.delete(operation.clientUuid);
    operation.clientUuid = "00000000-0000-4000-8000-000000000001";
    await db.outbox.put(operation);

    const first = await syncNow(userId);
    const second = await syncNow(userId);
    const stored = await db.outbox.get(operation.clientUuid);

    expect(first.conflict).toBe(1);
    expect(second.conflict).toBe(0);
    expect(syncCalls).toBe(1);
    expect(stored?.status).toBe("CONFLICT");
    expect(stored?.errorMessage).toContain("Stok kurang");
  });

  test("upgrade Dexie v3->v4: PK stocks berubah tanpa error dan outbox lama tetap ada", async () => {
    const userId = `upgrade-${crypto.randomUUID()}`;
    const dbName = `swms-kapal-${userId}`;

    // Bangun database persis seperti skema v3 lama (stocks ber-PK itemId).
    const oldDb = new Dexie(dbName);
    oldDb.version(1).stores({ pendingSync: "client_uuid, created_at" });
    oldDb
      .version(2)
      .stores({
        pendingSync: null,
        items: "id, kode, nama",
        locations: "id, kode",
        stocks: "itemId, updatedAt",
        requests: "id, clientUuid, status, createdAt",
        outbox:
          "clientUuid, operationType, status, createdAt, nextAttemptAt",
        syncState: "id",
      });
    oldDb.version(3).stores({
      items: "id, kode, nama, kapalId",
      locations: "id, kode, kapalId",
      requests: "id, clientUuid, status, createdAt, kapalId",
    });
    await oldDb.table("stocks").put({
      itemId: "item-1",
      stock: 5,
      stokMinimum: 1,
      updatedAt: new Date().toISOString(),
    });
    await oldDb.table("outbox").put({
      clientUuid: crypto.randomUUID(),
      operationType: "REQUEST_CREATE",
      payload: { keperluan: "uji upgrade", items: [] },
      dependencyId: null,
      schemaVersion: 1,
      status: "PENDING",
      attemptCount: 0,
      errorMessage: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      nextAttemptAt: null,
      resultId: null,
      resultNomor: null,
      file: null,
    });
    oldDb.close();

    // Buka dengan kode aplikasi terkini (v4): tidak boleh UpgradeError.
    const db = getLocalDb(userId);
    expect(await db.stocksByKapal.count()).toBe(0);
    await db.stocksByKapal.put({
      id: "kapal-1:item-1",
      kapalId: "kapal-1",
      itemId: "item-1",
      stock: 5,
      stokMinimum: 1,
      updatedAt: new Date().toISOString(),
    });
    expect(await db.stocksByKapal.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);

    db.close();
    await Dexie.delete(dbName);
  });
});
