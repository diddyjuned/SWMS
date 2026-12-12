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
  let gudangB!: { id: string; nama: string; username: string; role: "GUDANG" };
  let pemintaB!: { id: string; nama: string; username: string; role: "PEMINTA" };
  let approver!: { id: string; nama: string; username: string; role: "APPROVER" };
  let approverOnboard!: { id: string; nama: string; username: string; role: "APPROVER" };
  const extraItemIds: string[] = [];
  let kapalAId = "";
  let kapalBId = "";
  let itemId = "";
  let itemBId = "";
  let locationId = "";
  let locationBId = "";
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

    const kapalA = await db.kapal.create({
      data: {
        kode: `QA9-A-${suffix.toUpperCase()}`,
        nama: "Kapal QA A",
        aktif: true,
      },
      select: { id: true },
    });
    kapalAId = kapalA.id;
    const kapalB = await db.kapal.create({
      data: {
        kode: `QA9-B-${suffix.toUpperCase()}`,
        nama: "Kapal QA B",
        aktif: true,
      },
      select: { id: true },
    });
    kapalBId = kapalB.id;

    const mkUser = async (
      username: string,
      nama: string,
      role: "PEMINTA" | "GUDANG" | "APPROVER" | "ADMIN",
      kapalId: string | null,
    ) =>
      db.user.create({
        data: { username, nama, passwordHash, role, kapalId, aktif: true },
        select: {
          id: true,
          nama: true,
          username: true,
          role: true,
          kapalId: true,
        },
      });

    peminta1 = (await mkUser(`qa9p1_${suffix}`, "QA Peminta 1", "PEMINTA", kapalAId)) as never;
    peminta2 = (await mkUser(`qa9p2_${suffix}`, "QA Peminta 2", "PEMINTA", kapalAId)) as never;
    gudang = (await mkUser(`qa9g_${suffix}`, "QA Gudang", "GUDANG", kapalAId)) as never;
    gudangB = (await mkUser(`qa9gb_${suffix}`, "QA Gudang B", "GUDANG", kapalBId)) as never;
    pemintaB = (await mkUser(`qa9pb_${suffix}`, "QA Peminta B", "PEMINTA", kapalBId)) as never;
    // Approver/admin QA sengaja global (null) untuk menguji akses lintas kapal sah.
    approver = (await mkUser(`qa9a_${suffix}`, "QA Approver", "APPROVER", null)) as never;
    approverOnboard = (await mkUser(`qa9ao_${suffix}`, "QA Approver Onboard", "APPROVER", kapalAId)) as never;
    await mkUser(`qa9adm_${suffix}`, "QA Admin", "ADMIN", null);

    const location = await db.location.create({
      data: {
        kapalId: kapalAId,
        kode: `QA9-${suffix.toUpperCase()}`,
        nama: "Rak QA9",
      },
      select: { id: true },
    });
    locationId = location.id;
    const item = await db.item.create({
      data: {
        kapalId: kapalAId,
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
        kapalId: kapalAId,
        itemId,
        tipe: "MASUK",
        jumlah: 10,
        refType: "TEST-SEED",
        userId: gudang.id,
        clientUuid: randomUUID(),
      },
    });

    const locationB = await db.location.create({
      data: {
        kapalId: kapalBId,
        // Kode sama dengan kapal A — sah karena unik per kapal.
        kode: `QA9-${suffix.toUpperCase()}`,
        nama: "Rak QA9 B",
      },
      select: { id: true },
    });
    locationBId = locationB.id;
    const itemB = await db.item.create({
      data: {
        kapalId: kapalBId,
        kode: `QA9-${suffix.toUpperCase()}-ITEM`,
        nama: `Barang QA9 B ${suffix}`,
        satuan: "pcs",
        kategori: "QA",
        stokMinimum: 4,
        locationId: locationBId,
        aktif: true,
      },
      select: { id: true },
    });
    itemBId = itemB.id;
    await db.stockMovement.create({
      data: {
        kapalId: kapalBId,
        itemId: itemBId,
        tipe: "MASUK",
        jumlah: 7,
        refType: "TEST-SEED",
        userId: gudangB.id,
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
          { itemId: itemBId },
          ...(extraItemIds.length ? [{ itemId: { in: extraItemIds } }] : []),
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
    await db.item.deleteMany({
      where: { id: { in: [itemId, itemBId, ...extraItemIds] } },
    });
    await db.location.deleteMany({
      where: { id: { in: [locationId, locationBId] } },
    });
    await db.user.deleteMany({ where: { username: { contains: suffix } } });
    await db.kapal.deleteMany({ where: { id: { in: [kapalAId, kapalBId] } } });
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

  test("isolasi multi-kapal: gudang B tidak dapat memakai barang kapal A, stok B terpisah", async () => {
    const stockABefore = await stockLib.getStock(itemId);
    const stockBBefore = await stockLib.getStock(itemBId);
    expect(stockBBefore).toBe(7);

    // Gudang kapal B mencoba barang masuk memakai item kapal A → CONFLICT,
    // stok kapal A tidak berubah.
    const crossReceipt = await runOp(
      makeOp("GOODS_RECEIPT_CREATE", {
        nomor_surat: `QA9-X-${suffix}`,
        tanggal: "2026-12-12",
        pengirim: "PT QA9",
        items: [{ item_id: itemId, jumlah: 3 }],
      }),
      gudangB,
    );
    expect(crossReceipt.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId)).toBe(stockABefore);

    // Gudang kapal B mencatat barang masuk item B sendiri → SUCCESS dan
    // hanya stok B bertambah; nomor surat yang sama dengan kapal A tetap
    // dapat dipakai di kapal B (unik per kapal, bukan global).
    const receiptB = await runOp(
      makeOp("GOODS_RECEIPT_CREATE", {
        nomor_surat: `QA9-GR-${suffix}`,
        tanggal: "2026-12-12",
        pengirim: "PT QA9",
        items: [{ item_id: itemBId, jumlah: 2 }],
      }),
      gudangB,
    );
    if (receiptB.entity_id) receiptIds.push(receiptB.entity_id);
    expect(receiptB.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemBId)).toBe(stockBBefore + 2);
    expect(await stockLib.getStock(itemId)).toBe(stockABefore);

    // Peminta kapal B membuat permintaan dari item B; gudang kapal A yang
    // mencoba mengeceknya ditolak sebagai bukan kapalnya.
    const reqB = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Keperluan QA kapal B",
        items: [{ item_id: itemBId, jumlah: 1 }],
      }),
      pemintaB,
    );
    expect(reqB.status).toBe("SUCCESS");
    if (reqB.entity_id) requestIds.push(reqB.entity_id);
    if (reqB.nomor) nomors.push(reqB.nomor);

    const crossCheck = await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: reqB.entity_id,
        perlu_pengadaan: false,
        catatan_gudang: "Coba cek lintas kapal",
      }),
      gudang,
    );
    expect(crossCheck.status).toBe("CONFLICT");

    // Notifikasi permintaan baru kapal B hanya untuk gudang B (+ global),
    // bukan untuk gudang kapal A. Nomor REQ kapal A dan B bisa sama persis
    // (unik per kapal), jadi assertion memakai kapalId notifikasi.
    const notifGudangA = await db.notification.count({
      where: { userId: gudang.id, kapalId: kapalBId },
    });
    const notifGudangB = await db.notification.count({
      where: { userId: gudangB.id, kapalId: kapalBId },
    });
    expect(notifGudangA).toBe(0);
    expect(notifGudangB).toBeGreaterThanOrEqual(1);
  });

  test("hybrid: keluarkan langsung 1-klik stok rutin penuh (aman offline), parsial ditolak", async () => {
    const directItem = await db.item.create({
      data: {
        kapalId: kapalAId,
        kode: `QA9-DIR-${suffix.toUpperCase()}`,
        nama: `Barang Direct QA9 ${suffix}`,
        satuan: "pcs",
        stokMinimum: 1,
        kodeImpa: "123456",
        partNumber: "PN-DIRECT-1",
        locationId,
        aktif: true,
      },
      select: { id: true },
    });
    extraItemIds.push(directItem.id);
    await db.stockMovement.create({
      data: {
        kapalId: kapalAId,
        itemId: directItem.id,
        tipe: "MASUK",
        jumlah: 10,
        refType: "TEST-SEED",
        userId: gudang.id,
        clientUuid: randomUUID(),
      },
    });

    const req = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Penggantian rutin QA9",
        nama_mesin: "Main Engine No. 1",
        items: [{ item_id: directItem.id, jumlah: 2 }],
      }),
      peminta1,
    );
    expect(req.status).toBe("SUCCESS");
    if (req.entity_id) requestIds.push(req.entity_id);
    if (req.nomor) nomors.push(req.nomor);
    const stored = await db.goodsRequest.findUnique({
      where: { id: req.entity_id ?? "" },
      select: { namaMesin: true, status: true, gudangCheckedAt: true },
    });
    expect(stored?.namaMesin).toBe("Main Engine No. 1");
    expect(stored?.gudangCheckedAt).toBeNull();

    // Parsial lewat jalur langsung -> CONFLICT (wajib cek gudang + approval dulu).
    const partial = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: req.entity_id,
        items: [{ item_id: directItem.id, jumlah: 1 }],
      }),
      gudang,
    );
    expect(partial.status).toBe("CONFLICT");
    expect(await stockLib.getStock(directItem.id)).toBe(10);

    // Jumlah penuh 1-klik tanpa REQUEST_GUDANG_CHECK terpisah -> SUCCESS,
    // gudangCheckedAt terisi, audit khusus direct tercatat.
    const direct = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: req.entity_id,
        items: [{ item_id: directItem.id, jumlah: 2 }],
      }),
      gudang,
    );
    expect(direct.status).toBe("SUCCESS");
    expect(await stockLib.getStock(directItem.id)).toBe(8);
    const afterDirect = await db.goodsRequest.findUnique({
      where: { id: req.entity_id ?? "" },
      select: { status: true, gudangCheckedAt: true },
    });
    expect(afterDirect?.status).toBe("DIKELUARKAN");
    expect(afterDirect?.gudangCheckedAt).not.toBeNull();
    expect(
      await db.auditLog.count({
        where: {
          entityType: "REQUEST",
          entityId: req.entity_id ?? "",
          action: "REQUEST_ISSUED_DIRECT",
        },
      }),
    ).toBe(1);
  });

  test("hybrid routing: approval ditolak sebelum cek gudang; Perlu Pengadaan hanya global + notif otomatis", async () => {
    const req = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Suku cadang perlu pesan QA9",
        items: [{ item_id: itemId, jumlah: 1 }],
      }),
      peminta1,
    );
    expect(req.status).toBe("SUCCESS");
    if (req.entity_id) requestIds.push(req.entity_id);
    if (req.nomor) nomors.push(req.nomor);

    // Approver onboard/global tidak boleh memutuskan sebelum gudang cek stok.
    const prematureApprove = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: req.entity_id,
        keputusan: "DISETUJUI",
        catatan: "Coba bypass sebelum gudang cek",
      }),
      approverOnboard,
    );
    expect(prematureApprove.status).toBe("CONFLICT");
    expect(
      (await db.goodsRequest.findUnique({ where: { id: req.entity_id ?? "" } }))
        ?.status,
    ).toBe("DIAJUKAN");

    const checked = await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: req.entity_id,
        perlu_pengadaan: true,
        catatan_gudang: "Stok habis, perlu pesan QA9",
      }),
      gudang,
    );
    expect(checked.status).toBe("SUCCESS");

    // Notifikasi Perlu Pengadaan otomatis terkirim ke approver global (darat).
    const notifGlobalCount = await db.notification.count({
      where: {
        userId: approver.id,
        kapalId: kapalAId,
        pesan: { contains: req.nomor ?? "" },
      },
    });
    expect(notifGlobalCount).toBeGreaterThanOrEqual(1);

    const onboardApprove = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: req.entity_id,
        keputusan: "DISETUJUI",
        catatan: "Coba approver onboard",
      }),
      approverOnboard,
    );
    expect(onboardApprove.status).toBe("CONFLICT");
    expect(
      (await db.goodsRequest.findUnique({ where: { id: req.entity_id ?? "" } }))
        ?.status,
    ).toBe("DIAJUKAN");

    const globalApprove = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: req.entity_id,
        keputusan: "DISETUJUI",
        catatan: "Disetujui darat QA9",
      }),
      approver,
    );
    expect(globalApprove.status).toBe("SUCCESS");
  });

  test("field maritim: ITEM_CREATE menyimpan kodeImpa/partNumber dan menolak IMPA tak valid", async () => {
    const created = await runOp(
      makeOp("ITEM_CREATE", {
        kode: `QA9-FLD-${suffix.toUpperCase()}`,
        nama: `Barang Field QA9 ${suffix}`,
        spesifikasi: "",
        satuan: "pcs",
        kategori: "",
        kodeImpa: "654321",
        partNumber: "PN-FIELD-9",
        stokMinimum: 0,
        locationId,
      }),
      gudang,
    );
    expect(created.status).toBe("SUCCESS");
    if (created.entity_id) extraItemIds.push(created.entity_id);
    const stored = await db.item.findUnique({
      where: { id: created.entity_id ?? "" },
      select: { kodeImpa: true, partNumber: true },
    });
    expect(stored?.kodeImpa).toBe("654321");
    expect(stored?.partNumber).toBe("PN-FIELD-9");

    const invalid = await runOp(
      makeOp("ITEM_CREATE", {
        kode: `QA9-BAD-${suffix.toUpperCase()}`,
        nama: `Barang Bad QA9 ${suffix}`,
        satuan: "pcs",
        kodeImpa: "123",
        stokMinimum: 0,
        locationId: "",
      }),
      gudang,
    );
    expect(invalid.status).toBe("CONFLICT");
  });

  test("role map operasi kapal: hanya ADMIN, dan hanya global yang membuat kapal", () => {
    expect(handlers.OPERATION_ROLES.KAPAL_CREATE).toEqual(["ADMIN"]);
    expect(handlers.OPERATION_ROLES.KAPAL_TOGGLE_ACTIVE).toEqual(["ADMIN"]);
  });
});
