// @vitest-environment node
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Integration test terhadap PostgreSQL nyata (schema `swms_test`).
 * Dijalankan hanya bila TEST_DATABASE_URL disetel, misalnya:
 *   $env:TEST_DATABASE_URL = "<pooler-url>?schema=swms_test"
 *   npm run test:run -- src/lib/sync/sync.integration.test.ts
 * Tanpa variabel itu suite ini dilewati (tidak menyentuh database utama).
 */
const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

// Setiap operasi remote (pooler Supabase) bisa memakan beberapa detik.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

describe.skipIf(!hasTestDb)("QA integration — PostgreSQL nyata", () => {
  let db: PrismaClient;
  let handlers: typeof import("./handlers");
  let stockLib: typeof import("@/lib/stock");

  const suffix = randomUUID().slice(0, 8);
  const opUuids: string[] = [];
  const requestIds: string[] = [];
  const receiptIds: string[] = [];
  const sessionIds: string[] = [];
  const nomors: string[] = [];

  let peminta1!: { id: string; nama: string; username: string; role: "PEMINTA" };
  let peminta2!: { id: string; nama: string; username: string; role: "PEMINTA" };
  let gudang!: { id: string; nama: string; username: string; role: "GUDANG" };
  let approver!: { id: string; nama: string; username: string; role: "APPROVER" };
  let itemId = "";
  let locationId = "";
  let flowRequestId = "";
  let flowCreateOp: ReturnType<typeof makeOp> | null = null;
  let flowNomor = "";

  function makeOp(type: string, payload: Record<string, unknown>) {
    const client_uuid = randomUUID();
    opUuids.push(client_uuid);
    return {
      client_uuid,
      operation_type: type,
      payload,
      dependency_id: null,
      schema_version: 1,
    };
  }

  async function runOp(op: ReturnType<typeof makeOp>, user: unknown) {
    return handlers.processSyncOperation(
      op as never,
      user as never,
      { resultsByClientUuid: new Map() },
    );
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    vi.resetModules();
    db = (await import("@/lib/db")).db;
    handlers = await import("./handlers");
    stockLib = await import("@/lib/stock");

    const passwordHash = await bcrypt.hash("qa-pass-123", 10);
    const mkUser = async (
      username: string,
      nama: string,
      role: "PEMINTA" | "GUDANG" | "APPROVER" | "ADMIN",
    ) =>
      db.user.create({
        data: { username, nama, passwordHash, role, aktif: true },
        select: { id: true, nama: true, username: true, role: true },
      });

    peminta1 = (await mkUser(`qa9p1_${suffix}`, "QA Peminta 1", "PEMINTA")) as never;
    peminta2 = (await mkUser(`qa9p2_${suffix}`, "QA Peminta 2", "PEMINTA")) as never;
    gudang = (await mkUser(`qa9g_${suffix}`, "QA Gudang", "GUDANG")) as never;
    approver = (await mkUser(`qa9a_${suffix}`, "QA Approver", "APPROVER")) as never;
    await mkUser(`qa9adm_${suffix}`, "QA Admin", "ADMIN");

    const location = await db.location.create({
      data: { kode: `QA9-${suffix.toUpperCase()}`, nama: "Rak QA9" },
      select: { id: true },
    });
    locationId = location.id;
    const item = await db.item.create({
      data: {
        kode: `QA9-${suffix.toUpperCase()}-ITEM`,
        nama: `Barang QA9 ${suffix}`,
        satuan: "pcs",
        kategori: "QA",
        stokMinimum: 4,
        locationId,
        aktif: true,
      },
      select: { id: true },
    });
    itemId = item.id;
    await db.stockMovement.create({
      data: {
        itemId,
        tipe: "MASUK",
        jumlah: 10,
        refType: "TEST-SEED",
        userId: gudang.id,
        clientUuid: randomUUID(),
      },
    });
  });

  afterAll(async () => {
    if (!db) return;
    await db.syncOperation.deleteMany({
      where: { clientUuid: { in: opUuids } },
    });
    await db.syncLog.deleteMany({ where: { clientUuid: { in: opUuids } } });
    for (const nomor of nomors) {
      await db.notification.deleteMany({
        where: { pesan: { contains: nomor } },
      });
    }
    await db.stockMovement.deleteMany({
      where: {
        OR: [
          { itemId },
          { refId: { in: [...requestIds, ...sessionIds, ...receiptIds] } },
        ],
      },
    });
    await db.auditLog.deleteMany({
      where: {
        OR: [
          {
            entityId: {
              in: [...requestIds, ...sessionIds, ...receiptIds],
            },
          },
          { user: { username: { contains: suffix } } },
        ],
      },
    });
    await db.goodsReceipt.deleteMany({ where: { id: { in: receiptIds } } });
    await db.goodsRequest.deleteMany({ where: { id: { in: requestIds } } });
    await db.stocktakeSession.deleteMany({
      where: { id: { in: sessionIds } },
    });
    await db.item.deleteMany({ where: { id: itemId } });
    await db.location.deleteMany({ where: { id: locationId } });
    await db.user.deleteMany({ where: { username: { contains: suffix } } });
    await db.$disconnect();
  });

  test("role map operasi sesuai kewenangan", () => {
    expect(handlers.OPERATION_ROLES.REQUEST_APPROVE).toEqual(["APPROVER"]);
    expect(handlers.OPERATION_ROLES.REQUEST_ISSUE).toEqual(["GUDANG"]);
    expect(handlers.OPERATION_ROLES.USER_CREATE).toEqual(["ADMIN"]);
    expect(handlers.OPERATION_ROLES.ITEM_CREATE).toEqual([
      "ADMIN",
      "GUDANG",
    ]);
    expect(handlers.OPERATION_ROLES.STOCKTAKE_POST).toEqual(["GUDANG"]);
  });

  test("barang masuk via sync membuat movement MASUK dan stok bertambah", async () => {
    const before = await stockLib.getStock(itemId);
    const receiptOp = makeOp("GOODS_RECEIPT_CREATE", {
      nomor_surat: `QA9-GR-${suffix}`,
      tanggal: "2026-12-12",
      pengirim: "PT QA9",
      items: [{ item_id: itemId, jumlah: 5 }],
    });
    const result = await runOp(receiptOp, gudang);
    if (result.entity_id) receiptIds.push(result.entity_id);
    if (result.nomor) nomors.push(result.nomor);

    expect(result.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId)).toBe(before + 5);
    const movements = await db.stockMovement.findMany({
      where: { refId: result.entity_id ?? "" },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0].tipe).toBe("MASUK");
  });

  test("alur lengkap: buat -> cek -> setujui -> keluarkan sebagian -> konfirmasi", async () => {
    flowCreateOp = makeOp("REQUEST_CREATE", {
      keperluan: "QA alur lengkap tahap 9",
      items: [{ item_id: itemId, jumlah: 4 }],
    });
    const created = await runOp(flowCreateOp, peminta1);
    flowRequestId = created.entity_id ?? "";
    flowNomor = created.nomor ?? "";
    if (flowRequestId) requestIds.push(flowRequestId);
    if (flowNomor) nomors.push(flowNomor);
    expect(created.status).toBe("SUCCESS");

    const checked = await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: flowRequestId,
        perlu_pengadaan: false,
        catatan_gudang: "Stok cukup QA9",
      }),
      gudang,
    );
    expect(checked.status).toBe("SUCCESS");

    const approved = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: flowRequestId,
        keputusan: "DISETUJUI",
        catatan: "Disetujui QA9",
      }),
      approver,
    );
    expect(approved.status).toBe("SUCCESS");

    const stockBeforeIssue = await stockLib.getStock(itemId);
    const issued = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: flowRequestId,
        items: [{ item_id: itemId, jumlah: 2 }],
      }),
      gudang,
    );
    expect(issued.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId)).toBe(stockBeforeIssue - 2);

    const confirmed = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: flowRequestId }),
      peminta1,
    );
    expect(confirmed.status).toBe("SUCCESS");
    const finalRequest = await db.goodsRequest.findUnique({
      where: { id: flowRequestId },
      select: { status: true },
    });
    expect(finalRequest?.status).toBe("SELESAI");

    const audits = await db.auditLog.findMany({
      where: { entityType: "REQUEST", entityId: flowRequestId },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    });
    expect(audits.map((a) => a.action)).toEqual([
      "REQUEST_CREATED",
      "REQUEST_GUDANG_CHECKED",
      "REQUEST_APPROVED",
      "REQUEST_ISSUED",
      "REQUEST_RECEIPT_CONFIRMED",
    ]);
  });

  test("idempotency: replay sama SUCCESS, payload beda CONFLICT, lintas akun CONFLICT", async () => {
    const replay = await runOp(flowCreateOp!, peminta1);
    expect(replay.status).toBe("SUCCESS");
    expect(replay.entity_id).toBe(flowRequestId);

    const mismatch = await runOp(
      {
        ...flowCreateOp!,
        payload: {
          keperluan: "Payload lain QA9",
          items: [{ item_id: itemId, jumlah: 9 }],
        },
      },
      peminta1,
    );
    expect(mismatch.status).toBe("CONFLICT");

    const crossAccount = await runOp(flowCreateOp!, peminta2);
    expect(crossAccount.status).toBe("CONFLICT");
    expect(crossAccount.message).toContain("akun lain");
    expect(crossAccount.entity_id).toBeNull();

    const count = await db.goodsRequest.count({
      where: { clientUuid: flowCreateOp!.client_uuid },
    });
    expect(count).toBe(1);
  });

  test("UUID sama untuk tipe operasi berbeda ditolak sebagai konflik tipe", async () => {
    const confirmOp = makeOp("REQUEST_CONFIRM_RECEIPT", {
      request_id: flowRequestId,
    });
    const first = await runOp(confirmOp, peminta1);
    expect(first.status).toBe("CONFLICT"); // sudah SELESAI dari alur utama

    const asReview = await runOp(
      {
        ...confirmOp,
        operation_type: "EMERGENCY_REVIEW",
      } as never,
      peminta1,
    );
    expect(asReview.status).toBe("CONFLICT");
    expect(asReview.message).toContain("tipe operasi");
  });

  test("rejection tercatat dan pengeluaran setelahnya ditolak", async () => {
    const created = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "QA ditolak tahap 9",
        items: [{ item_id: itemId, jumlah: 1 }],
      }),
      peminta2,
    );
    const requestId = created.entity_id ?? "";
    if (requestId) requestIds.push(requestId);
    if (created.nomor) nomors.push(created.nomor);
    expect(created.status).toBe("SUCCESS");

    await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: requestId,
        perlu_pengadaan: false,
        catatan_gudang: "Dicek QA9",
      }),
      gudang,
    );
    const rejected = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: requestId,
        keputusan: "DITOLAK",
        catatan: "Ditolak QA9",
      }),
      approver,
    );
    expect(rejected.status).toBe("SUCCESS");
    expect(
      (await db.goodsRequest.findUnique({ where: { id: requestId } }))?.status,
    ).toBe("DITOLAK");

    const issueAttempt = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: requestId,
        items: [{ item_id: itemId, jumlah: 1 }],
      }),
      gudang,
    );
    expect(issueAttempt.status).toBe("CONFLICT");
  });

  test("keluar melebihi stok: CONFLICT, tanpa movement parsial, status tetap", async () => {
    const stock = await stockLib.getStock(itemId);
    const created = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "QA melebihi stok tahap 9",
        items: [{ item_id: itemId, jumlah: stock + 5 }],
      }),
      peminta1,
    );
    const requestId = created.entity_id ?? "";
    if (requestId) requestIds.push(requestId);
    if (created.nomor) nomors.push(created.nomor);

    await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: requestId,
        perlu_pengadaan: true,
        catatan_gudang: "Kurang QA9",
      }),
      gudang,
    );
    await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: requestId,
        keputusan: "DISETUJUI",
        catatan: "Disetujui QA9",
      }),
      approver,
    );

    const issue = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: requestId,
        items: [{ item_id: itemId, jumlah: stock + 1 }],
      }),
      gudang,
    );
    expect(issue.status).toBe("CONFLICT");
    expect(issue.message).toContain("stok");
    expect(
      (await db.goodsRequest.findUnique({ where: { id: requestId } }))?.status,
    ).toBe("DISETUJUI");
    expect(await stockLib.getStock(itemId)).toBe(stock);
    expect(
      await db.stockMovement.count({
        where: { refId: requestId, tipe: "KELUAR" },
      }),
    ).toBe(0);
  });

  test("concurrency: dua darurat bersamaan hanya satu yang berhasil, stok tidak negatif", async () => {
    const stock = await stockLib.getStock(itemId);
    const qty = Math.max(1, stock - 2);
    const race = (keterangan: string) =>
      makeOp("EMERGENCY_OUTBOUND", {
        item_id: itemId,
        jumlah: qty,
        alasan: keterangan,
        dipakai_oleh: "Petugas QA9",
      });
    const opA = race("Race QA9 A");
    const opB = race("Race QA9 B");

    const [resA, resB] = await Promise.all([
      runOp(opA, gudang),
      runOp(opB, gudang),
    ]);
    const results = [resA, resB];
    const winner = results.find((r) => r.status === "SUCCESS");
    if (winner?.entity_id) requestIds.push(winner.entity_id);
    if (winner?.nomor) nomors.push(winner.nomor);

    expect(results.filter((r) => r.status === "SUCCESS")).toHaveLength(1);
    expect(results.filter((r) => r.status === "CONFLICT")).toHaveLength(1);
    const finalStock = await stockLib.getStock(itemId);
    expect(finalStock).toBe(stock - qty);
    expect(finalStock).toBeGreaterThanOrEqual(0);
  });

  test("stok opname: snapshot -> hitung -> ajukan -> setujui -> posting PENYESUAIAN", async () => {
    const created = await runOp(
      makeOp("STOCKTAKE_CREATE", { location_id: locationId, notes: "QA9" }),
      gudang,
    );
    const sessionId = created.entity_id ?? "";
    if (sessionId) sessionIds.push(sessionId);
    if (created.nomor) nomors.push(created.nomor);
    expect(created.status).toBe("SUCCESS");

    const session = await db.stocktakeSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: { items: true },
    });
    const target = session.items.find((row) => row.itemId === itemId);
    expect(target).toBeTruthy();
    const physicalQty = Math.max(0, (target?.systemQtySnapshot ?? 0) - 1);

    const saved = await runOp(
      makeOp("STOCKTAKE_SAVE_COUNTS", {
        session_id: sessionId,
        entries: session.items.map((row) => ({
          item_id: row.itemId,
          counted_qty:
            row.itemId === itemId ? physicalQty : row.systemQtySnapshot,
          count_notes: null,
        })),
      }),
      gudang,
    );
    expect(saved.status).toBe("SUCCESS");

    const submitted = await runOp(
      makeOp("STOCKTAKE_SUBMIT", { session_id: sessionId }),
      gudang,
    );
    expect(submitted.status).toBe("SUCCESS");

    const approved = await runOp(
      makeOp("STOCKTAKE_APPROVE", {
        session_id: sessionId,
        keputusan: "DISETUJUI",
        catatan: "Disetujui QA9",
      }),
      approver,
    );
    expect(approved.status).toBe("SUCCESS");

    const postOp = makeOp("STOCKTAKE_POST", { session_id: sessionId });
    const posted = await runOp(postOp, gudang);
    expect(posted.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId)).toBe(physicalQty);

    const adjustments = await db.stockMovement.findMany({
      where: { refId: sessionId, refType: "STOCKTAKE" },
    });
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0].tipe).toBe("PENYESUAIAN");
    expect(adjustments[0].jumlah).toBe(
      physicalQty - (target?.systemQtySnapshot ?? 0),
    );

    const replayed = await runOp(postOp, gudang);
    expect(replayed.status).toBe("SUCCESS");
    expect(
      await db.stockMovement.count({
        where: { refId: sessionId, refType: "STOCKTAKE" },
      }),
    ).toBe(1);
  });
});
