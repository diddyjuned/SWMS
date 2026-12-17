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
 *
 * Model B: katalog & saldo awal di Gudang Pusat; kapal meng-order,
 * gudang pusat mengecek & mengirim, kantor menyetujui, kapal menerima
 * (saldo kapal bertambah), isolasi antar kapal tetap terjaga.
 */
const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

// Setiap operasi remote (pooler Supabase) bisa memakan beberapa detik.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const PNG_1X1_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAAASUVORK5CYII=";

describe.skipIf(!hasTestDb)("QA integration — PostgreSQL nyata (Model B)", () => {
  let db: PrismaClient;
  let handlers: typeof import("./handlers");
  let stockLib: typeof import("@/lib/stock");

  const suffix = randomUUID().slice(0, 8);
  const opUuids: string[] = [];
  const requestIds: string[] = [];
  const receiptIds: string[] = [];
  const sessionIds: string[] = [];
  const nomors: string[] = [];
  const extraItemIds: string[] = [];
  const extraLocationIds: string[] = [];
  const proposalIds: string[] = [];

  type QaUser = {
    id: string;
    nama: string;
    username: string;
    role: string;
    kapalId: string | null;
    isKoordinator?: boolean;
    departemen?: string | null;
  };
  let pemohonA1!: QaUser;
  let pemohonA2!: QaUser;
  let pemohonB!: QaUser;
  let gudangPusat!: QaUser;
  let approver!: QaUser;
  let approverBound!: QaUser;
  let admin!: QaUser;
  let pusatId = "";
  let kapalAId = "";
  let kapalBId = "";
  let itemId = "";
  let locationId = "";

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

  function trackRequest(result: {
    entity_id?: string | null;
    nomor?: string | null;
  }) {
    if (result.entity_id) requestIds.push(result.entity_id);
    if (result.nomor) nomors.push(result.nomor);
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    vi.resetModules();
    db = (await import("@/lib/db")).db;
    handlers = await import("./handlers");
    stockLib = await import("@/lib/stock");

    const passwordHash = await bcrypt.hash("qa-pass-123", 10);

    const pusat = await db.kapal.create({
      data: {
        kode: `QA9-PUSAT-${suffix.toUpperCase()}`,
        nama: "Gudang Pusat QA9",
        isPusat: true,
        aktif: true,
      },
      select: { id: true },
    });
    pusatId = pusat.id;
    const kapalA = await db.kapal.create({
      data: {
        kode: `QA9-A-${suffix.toUpperCase()}`,
        nama: "Kapal QA A",
        isPusat: false,
        aktif: true,
      },
      select: { id: true },
    });
    kapalAId = kapalA.id;
    const kapalB = await db.kapal.create({
      data: {
        kode: `QA9-B-${suffix.toUpperCase()}`,
        nama: "Kapal QA B",
        isPusat: false,
        aktif: true,
      },
      select: { id: true },
    });
    kapalBId = kapalB.id;

    const mkUser = async (
      username: string,
      nama: string,
      role: "PEMOHON" | "GUDANG" | "APPROVER" | "ADMIN",
      kapalId: string | null,
      opts: { isKoordinator?: boolean; departemen?: string | null } = {},
    ) =>
      db.user.create({
        data: {
          username,
          nama,
          passwordHash,
          role,
          kapalId,
          aktif: true,
          isKoordinator: opts.isKoordinator ?? false,
          departemen: opts.departemen ?? null,
        },
        select: {
          id: true,
          nama: true,
          username: true,
          role: true,
          kapalId: true,
          isKoordinator: true,
          departemen: true,
        },
      });

    pemohonA1 = (await mkUser(`qa9pa1_${suffix}`, "QA Koordinator A1", "PEMOHON", kapalAId, { isKoordinator: true })) as QaUser;
    pemohonA2 = (await mkUser(`qa9pa2_${suffix}`, "QA Kru A2", "PEMOHON", kapalAId, { departemen: "ENGINE" })) as QaUser;
    pemohonB = (await mkUser(`qa9pb_${suffix}`, "QA Koordinator B", "PEMOHON", kapalBId, { isKoordinator: true })) as QaUser;
    gudangPusat = (await mkUser(`qa9gp_${suffix}`, "QA Gudang Pusat", "GUDANG", pusatId)) as QaUser;
    approver = (await mkUser(`qa9ap_${suffix}`, "QA Approver Kantor", "APPROVER", null)) as QaUser;
    approverBound = (await mkUser(`qa9ao_${suffix}`, "QA Approver Terikat", "APPROVER", kapalAId)) as QaUser;
    admin = (await mkUser(`qa9adm_${suffix}`, "QA Admin", "ADMIN", null)) as QaUser;

    const location = await db.location.create({
      data: {
        kapalId: pusatId,
        kode: `QA9-${suffix.toUpperCase()}`,
        nama: "Rak Pusat QA9",
      },
      select: { id: true },
    });
    locationId = location.id;
    const item = await db.item.create({
      data: {
        kapalId: pusatId,
        kode: `QA9-${suffix.toUpperCase()}-ITEM`,
        nama: `Barang Pusat QA9 ${suffix}`,
        satuan: "pcs",
        kategori: "QA",
        kodeImpa: "123456",
        partNumber: "PN-QA9-1",
        stokMinimum: 4,
        locationId,
        aktif: true,
      },
      select: { id: true },
    });
    itemId = item.id;
    await db.stockMovement.create({
      data: {
        kapalId: pusatId,
        itemId,
        tipe: "MASUK",
        jumlah: 20,
        refType: "TEST-SEED",
        userId: gudangPusat.id,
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
          ...(extraItemIds.length ? [{ itemId: { in: extraItemIds } }] : []),
          { refId: { in: [...requestIds, ...sessionIds, ...receiptIds] } },
        ],
      },
    });
    await db.auditLog.deleteMany({
      where: {
        OR: [
          { entityId: { in: [...requestIds, ...sessionIds, ...receiptIds] } },
          { user: { username: { contains: suffix } } },
        ],
      },
    });
    await db.toolLoan.deleteMany({
      where: { kapalId: { in: [pusatId, kapalAId, kapalBId] } },
    });
    await db.goodsReceipt.deleteMany({ where: { id: { in: receiptIds } } });
    await db.shipProposal.deleteMany({
      where: { id: { in: proposalIds } },
    });
    await db.goodsRequest.deleteMany({ where: { id: { in: requestIds } } });
    await db.stocktakeSession.deleteMany({
      where: { id: { in: sessionIds } },
    });
    await db.item.deleteMany({
      where: { id: { in: [itemId, ...extraItemIds] } },
    });
    await db.location.deleteMany({
      where: { id: { in: [locationId, ...extraLocationIds] } },
    });
    await db.user.deleteMany({ where: { username: { contains: suffix } } });
    await db.kapal.deleteMany({
      where: { id: { in: [pusatId, kapalAId, kapalBId] } },
    });
    await db.$disconnect();
  });

  test("role map operasi sesuai kewenangan Model B", () => {
    expect(handlers.OPERATION_ROLES.REQUEST_APPROVE).toEqual(["APPROVER"]);
    expect(handlers.OPERATION_ROLES.REQUEST_ISSUE).toEqual(["GUDANG"]);
    expect(handlers.OPERATION_ROLES.REQUEST_CREATE).toEqual(["PEMOHON"]);
    expect(handlers.OPERATION_ROLES.USER_CREATE).toEqual(["ADMIN"]);
    expect(handlers.OPERATION_ROLES.KAPAL_CREATE).toEqual(["ADMIN"]);
    expect(handlers.OPERATION_ROLES.ITEM_CREATE).toEqual([
      "ADMIN",
      "GUDANG",
    ]);
    expect(handlers.OPERATION_ROLES.STOCKTAKE_POST).toEqual([
      "GUDANG",
      "PEMOHON",
    ]);
    expect(handlers.OPERATION_ROLES.TOOL_LOAN_CREATE).toEqual(["PEMOHON"]);
    expect(handlers.OPERATION_ROLES.TOOL_LOAN_RETURN).toEqual(["PEMOHON"]);
    expect(handlers.OPERATION_ROLES.STOCK_TRANSFER).toEqual(["PEMOHON"]);
    expect(handlers.OPERATION_ROLES.STOCKTAKE_CREATE).toEqual([
      "GUDANG",
      "PEMOHON",
    ]);
  });

  test("barang masuk supplier menambah stok Gudang Pusat saja", async () => {
    const beforePusat = await stockLib.getStock(itemId, pusatId);
    const beforeKapalA = await stockLib.getStock(itemId, kapalAId);
    const receiptOp = makeOp("GOODS_RECEIPT_CREATE", {
      nomor_surat: `QA9-GR-${suffix}`,
      tanggal: "2026-12-13",
      pengirim: "PT QA9",
      items: [{ item_id: itemId, jumlah: 5 }],
    });
    const result = await runOp(receiptOp, gudangPusat);
    if (result.entity_id) receiptIds.push(result.entity_id);
    if (result.nomor) nomors.push(result.nomor);

    expect(result.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId, pusatId)).toBe(beforePusat + 5);
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(beforeKapalA);
    const movement = await db.stockMovement.findFirst({
      where: { refId: result.entity_id ?? "", refType: "GOODS_RECEIPT" },
      select: { kapalId: true },
    });
    expect(movement?.kapalId).toBe(pusatId);
  });

  test("alur distribusi lengkap: order -> cek pusat -> approve kantor -> kirim -> terima di kapal", async () => {
    const pusatBefore = await stockLib.getStock(itemId, pusatId);
    const shipBefore = await stockLib.getStock(itemId, kapalAId);

    const create = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Penggantian rutin QA9",
        nama_mesin: "Main Engine No. 1",
        items: [{ item_id: itemId, jumlah: 2 }],
      }),
      pemohonA1,
    );
    expect(create.status).toBe("SUCCESS");
    trackRequest(create);
    const storedNew = await db.goodsRequest.findUnique({
      where: { id: create.entity_id ?? "" },
      select: { kapalId: true, namaMesin: true, gudangCheckedAt: true },
    });
    expect(storedNew?.kapalId).toBe(kapalAId);
    expect(storedNew?.namaMesin).toBe("Main Engine No. 1");
    expect(storedNew?.gudangCheckedAt).toBeNull();

    // Kirim sebelum approval ditolak.
    const earlyIssue = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: create.entity_id,
        items: [{ item_id: itemId, jumlah: 2 }],
      }),
      gudangPusat,
    );
    expect(earlyIssue.status).toBe("CONFLICT");

    const checked = await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: create.entity_id,
        perlu_pengadaan: false,
        catatan_gudang: "Stok pusat cukup QA9",
      }),
      gudangPusat,
    );
    expect(checked.status).toBe("SUCCESS");

    const approved = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: create.entity_id,
        keputusan: "DISETUJUI",
        catatan: "Disetujui kantor QA9",
      }),
      approver,
    );
    expect(approved.status).toBe("SUCCESS");

    const shipped = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: create.entity_id,
        nomor_pengiriman: `SPG-QA9-${suffix}`,
        catatan_pengiriman: "Via agen pelabuhan QA9",
        items: [{ item_id: itemId, jumlah: 2 }],
      }),
      gudangPusat,
    );
    expect(shipped.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId, pusatId)).toBe(pusatBefore - 2);
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(shipBefore);
    const afterShip = await db.goodsRequest.findUnique({
      where: { id: create.entity_id ?? "" },
      select: { status: true, nomorPengiriman: true, dikirimPada: true },
    });
    expect(afterShip?.status).toBe("DIKELUARKAN");
    expect(afterShip?.nomorPengiriman).toBe(`SPG-QA9-${suffix}`);
    expect(afterShip?.dikirimPada).not.toBeNull();

    // Fase 4: kru bukan koordinator tidak boleh konfirmasi terima.
    const kruConfirm = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: create.entity_id }),
      pemohonA2,
    );
    expect(kruConfirm.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(shipBefore);

    // Koordinator kapal yang sama yang mengonfirmasi terima.
    const confirmOp = makeOp("REQUEST_CONFIRM_RECEIPT", {
      request_id: create.entity_id,
    });
    const confirmed = await runOp(confirmOp, pemohonA1);
    expect(confirmed.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(shipBefore + 2);
    expect(await stockLib.getStock(itemId, pusatId)).toBe(pusatBefore - 2);
    const afterReceive = await db.goodsRequest.findUnique({
      where: { id: create.entity_id ?? "" },
      select: { status: true, diterimaPada: true, diterimaOlehId: true },
    });
    expect(afterReceive?.status).toBe("SELESAI");
    expect(afterReceive?.diterimaOlehId).toBe(pemohonA1.id);
    expect(afterReceive?.diterimaPada).not.toBeNull();
    expect(
      await db.stockMovement.count({
        where: { refId: create.entity_id ?? "", refType: "REQUEST_RECEIVE" },
      }),
    ).toBe(1);

    // Konfirmasi kedua (operasi baru) ditolak tanpa MASUK ganda.
    const confirmAgain = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: create.entity_id }),
      pemohonA1,
    );
    expect(confirmAgain.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(shipBefore + 2);

    // Replay operasi konfirmasi yang sama persis: hasil registry, tanpa ganda.
    const replayed = await runOp(confirmOp, pemohonA1);
    expect(replayed.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(shipBefore + 2);

    const audits = await db.auditLog.findMany({
      where: { entityType: "REQUEST", entityId: create.entity_id ?? "" },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    });
    expect(audits.map((row) => row.action)).toEqual([
      "REQUEST_CREATED",
      "REQUEST_GUDANG_CHECKED",
      "REQUEST_APPROVED",
      "REQUEST_ISSUED",
      "REQUEST_RECEIPT_CONFIRMED",
    ]);
  });

  test("routing: approval sebelum cek gudang ditolak; Perlu Pengadaan hanya global + notifikasi otomatis", async () => {
    const req = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Suku cadang perlu pesan QA9",
        items: [{ item_id: itemId, jumlah: 1 }],
      }),
      pemohonA1,
    );
    expect(req.status).toBe("SUCCESS");
    trackRequest(req);

    const prematureApprove = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: req.entity_id,
        keputusan: "DISETUJUI",
        catatan: "Coba bypass sebelum gudang cek",
      }),
      approver,
    );
    expect(prematureApprove.status).toBe("CONFLICT");

    const checked = await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: req.entity_id,
        perlu_pengadaan: true,
        catatan_gudang: "Perlu pesan QA9",
      }),
      gudangPusat,
    );
    expect(checked.status).toBe("SUCCESS");

    const notifGlobalCount = await db.notification.count({
      where: {
        userId: approver.id,
        kapalId: kapalAId,
        pesan: { contains: req.nomor ?? "" },
      },
    });
    expect(notifGlobalCount).toBeGreaterThanOrEqual(1);

    const boundApprove = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: req.entity_id,
        keputusan: "DISETUJUI",
        catatan: "Coba approver terikat",
      }),
      approverBound,
    );
    expect(boundApprove.status).toBe("CONFLICT");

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

  test("kirim melebihi stok Gudang Pusat ditolak tanpa mengubah stok/status", async () => {
    const pusatBefore = await stockLib.getStock(itemId, pusatId);
    const req = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Order besar QA9",
        items: [{ item_id: itemId, jumlah: 9999 }],
      }),
      pemohonA1,
    );
    expect(req.status).toBe("SUCCESS");
    trackRequest(req);
    expect(
      (
        await runOp(
          makeOp("REQUEST_GUDANG_CHECK", {
            request_id: req.entity_id,
            perlu_pengadaan: false,
            catatan_gudang: "Dicek QA9",
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_APPROVE", {
            request_id: req.entity_id,
            keputusan: "DISETUJUI",
            catatan: "Disetujui QA9",
          }),
          approver,
        )
      ).status,
    ).toBe("SUCCESS");

    const shipped = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: req.entity_id,
        items: [{ item_id: itemId, jumlah: 9999 }],
      }),
      gudangPusat,
    );
    expect(shipped.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId, pusatId)).toBe(pusatBefore);
    expect(
      (await db.goodsRequest.findUnique({ where: { id: req.entity_id ?? "" } }))
        ?.status,
    ).toBe("DISETUJUI");
    expect(
      await db.stockMovement.count({
        where: { refId: req.entity_id ?? "", refType: "REQUEST" },
      }),
    ).toBe(0);
  });

  test("isolasi Model B: saldo & order Kapal B terpisah; B tidak bisa konfirmasi order A", async () => {
    const stockA0 = await stockLib.getStock(itemId, kapalAId);
    const stockB0 = await stockLib.getStock(itemId, kapalBId);

    // Order Kapal B sampai terima.
    const reqB = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Keperluan QA kapal B",
        items: [{ item_id: itemId, jumlah: 1 }],
      }),
      pemohonB,
    );
    expect(reqB.status).toBe("SUCCESS");
    trackRequest(reqB);
    expect(
      (
        await runOp(
          makeOp("REQUEST_GUDANG_CHECK", {
            request_id: reqB.entity_id,
            perlu_pengadaan: false,
            catatan_gudang: "Stok pusat cukup QA9",
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_APPROVE", {
            request_id: reqB.entity_id,
            keputusan: "DISETUJUI",
            catatan: "Disetujui QA9",
          }),
          approver,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_ISSUE", {
            request_id: reqB.entity_id,
            items: [{ item_id: itemId, jumlah: 1 }],
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: reqB.entity_id }),
          pemohonB,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId, kapalBId)).toBe(stockB0 + 1);
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0);

    // Order Kapal A sampai Dalam Pengiriman, lalu Kapal B mencoba menerima.
    const reqA = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Isolasi konfirmasi QA9",
        items: [{ item_id: itemId, jumlah: 1 }],
      }),
      pemohonA1,
    );
    expect(reqA.status).toBe("SUCCESS");
    trackRequest(reqA);
    expect(
      (
        await runOp(
          makeOp("REQUEST_GUDANG_CHECK", {
            request_id: reqA.entity_id,
            perlu_pengadaan: false,
            catatan_gudang: "Stok pusat cukup QA9",
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_APPROVE", {
            request_id: reqA.entity_id,
            keputusan: "DISETUJUI",
            catatan: "Disetujui QA9",
          }),
          approver,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_ISSUE", {
            request_id: reqA.entity_id,
            items: [{ item_id: itemId, jumlah: 1 }],
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");

    const crossConfirm = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: reqA.entity_id }),
      pemohonB,
    );
    expect(crossConfirm.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0);

    expect(
      (
        await runOp(
          makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: reqA.entity_id }),
          pemohonA1,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0 + 1);
  });

  test("VESSEL_CONSUME: pemakaian kapal 1-klik mengurangi saldo kapal sendiri saja, over-stock & role lain ditolak", async () => {
    const stockA0 = await stockLib.getStock(itemId, kapalAId);
    const stockB0 = await stockLib.getStock(itemId, kapalBId);
    expect(stockA0).toBeGreaterThan(0);

    const consumed = await runOp(
      makeOp("VESSEL_CONSUME", {
        item_id: itemId,
        jumlah: 1,
        keperluan: "Ganti filter rutin QA9",
        nama_mesin: "Main Engine No. 1",
        dipakai_oleh: "Masinis Jaga QA9",
      }),
      pemohonA1,
    );
    expect(consumed.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0 - 1);
    expect(await stockLib.getStock(itemId, kapalBId)).toBe(stockB0);

    const movement = await db.stockMovement.findFirst({
      where: { refType: "PEMAKAIAN_KAPAL", kapalId: kapalAId, itemId },
      select: { jumlah: true, catatan: true },
    });
    expect(movement?.jumlah).toBe(1);
    expect(movement?.catatan).toContain("Main Engine No. 1");
    expect(movement?.catatan).toContain("Masinis Jaga QA9");
    expect(
      await db.auditLog.count({
        where: { action: "VESSEL_ITEM_CONSUMED", kapalId: kapalAId },
      }),
    ).toBeGreaterThanOrEqual(1);

    const over = await runOp(
      makeOp("VESSEL_CONSUME", {
        item_id: itemId,
        jumlah: 9999,
        keperluan: "Coba melebihi stok QA9",
        dipakai_oleh: "Masinis Jaga QA9",
      }),
      pemohonA1,
    );
    expect(over.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0 - 1);

    // Gudang pusat bukan pemakai kapal: handler menolak role selain PEMOHON.
    const wrongRole = await runOp(
      makeOp("VESSEL_CONSUME", {
        item_id: itemId,
        jumlah: 1,
        keperluan: "Coba role salah QA9",
        dipakai_oleh: "Petugas Pusat QA9",
      }),
      gudangPusat,
    );
    expect(wrongRole.status).toBe("CONFLICT");

    // Kapal B memakai saldo B sendiri (tidak menyentuh saldo A).
    if (stockB0 > 0) {
      const consumedB = await runOp(
        makeOp("VESSEL_CONSUME", {
          item_id: itemId,
          jumlah: 1,
          keperluan: "Pemakaian QA kapal B",
          dipakai_oleh: "Kru B QA9",
        }),
        pemohonB,
      );
      expect(consumedB.status).toBe("SUCCESS");
      expect(await stockLib.getStock(itemId, kapalBId)).toBe(stockB0 - 1);
      expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0 - 1);
    }
  });

  test("USER_CREATE Model B: pemohon kapal operasional, gudang hanya pusat, approver/admin hanya global", async () => {
    const base = { nama: "QA User Baru", password: "qa-pass-123" };

    const pemohonNoKapal = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un1_${suffix}`,
        role: "PEMOHON",
      }),
      admin,
    );
    expect(pemohonNoKapal.status).toBe("CONFLICT");

    const pemohonPusat = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un2_${suffix}`,
        role: "PEMOHON",
        kapalId: pusatId,
      }),
      admin,
    );
    expect(pemohonPusat.status).toBe("CONFLICT");

    const pemohonOk = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un3_${suffix}`,
        role: "PEMOHON",
        kapalId: kapalAId,
      }),
      admin,
    );
    expect(pemohonOk.status).toBe("SUCCESS");

    const gudangKapal = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un4_${suffix}`,
        role: "GUDANG",
        kapalId: kapalAId,
      }),
      admin,
    );
    expect(gudangKapal.status).toBe("CONFLICT");

    const gudangPusatOk = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un5_${suffix}`,
        role: "GUDANG",
      }),
      admin,
    );
    expect(gudangPusatOk.status).toBe("SUCCESS");
    const gudangRow = await db.user.findUnique({
      where: { id: gudangPusatOk.entity_id ?? "" },
      select: { kapalId: true },
    });
    expect(gudangRow?.kapalId).toBe(pusatId);

    const approverBoundRow = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un6_${suffix}`,
        role: "APPROVER",
        kapalId: kapalAId,
      }),
      admin,
    );
    expect(approverBoundRow.status).toBe("CONFLICT");

    const approverGlobalOk = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un7_${suffix}`,
        role: "APPROVER",
        kapalId: "",
      }),
      admin,
    );
    expect(approverGlobalOk.status).toBe("SUCCESS");
  });

  test("field maritim + foto produk: ITEM_CREATE menyimpan kodeImpa/partNumber; foto tak valid CONFLICT", async () => {
    const created = await runOp(
      makeOp("ITEM_CREATE", {
        kode: `QA9-FLD-${suffix.toUpperCase()}`,
        nama: `Barang Field QA9 ${suffix}`,
        spesifikasi: "",
        satuan: "pcs",
        kategori: "",
        kodeImpa: "654321",
        partNumber: "PN-FIELD-9",
        foto_data_url: PNG_1X1_DATA_URL,
        stokMinimum: 0,
        locationId,
      }),
      gudangPusat,
    );
    expect(created.status).toBe("SUCCESS");
    if (created.entity_id) extraItemIds.push(created.entity_id);
    const stored = await db.item.findUnique({
      where: { id: created.entity_id ?? "" },
      select: { kodeImpa: true, partNumber: true, fotoUrl: true, kapalId: true },
    });
    expect(stored?.kodeImpa).toBe("654321");
    expect(stored?.partNumber).toBe("PN-FIELD-9");
    expect(stored?.kapalId).toBe(pusatId);
    // Tanpa konfigurasi storage di env test fotoUrl null; bila terkonfigurasi
    // (dari .env) URL-nya pasti bucket item-photos.
    expect(
      stored?.fotoUrl === null ||
        stored?.fotoUrl?.includes("/item-photos/"),
    ).toBe(true);

    const invalidPhoto = await runOp(
      makeOp("ITEM_CREATE", {
        kode: `QA9-BAD-${suffix.toUpperCase()}`,
        nama: `Barang Bad QA9 ${suffix}`,
        satuan: "pcs",
        kodeImpa: "123",
        stokMinimum: 0,
        locationId: "",
      }),
      gudangPusat,
    );
    expect(invalidPhoto.status).toBe("CONFLICT");
    expect(
      await db.item.count({
        where: { kode: `QA9-BAD-${suffix.toUpperCase()}` },
      }),
    ).toBe(0);

    const fakePhoto = await runOp(
      makeOp("ITEM_CREATE", {
        kode: `QA9-FAK-${suffix.toUpperCase()}`,
        nama: `Barang Fake QA9 ${suffix}`,
        satuan: "pcs",
        stokMinimum: 0,
        locationId: "",
        foto_data_url: `data:image/png;base64,${Buffer.from("bukan png").toString("base64")}`,
      }),
      gudangPusat,
    );
    expect(fakePhoto.status).toBe("CONFLICT");
    expect(
      await db.item.count({
        where: { kode: `QA9-FAK-${suffix.toUpperCase()}` },
      }),
    ).toBe(0);
  });

  test("stok opname pusat: snapshot -> hitung -> ajukan -> approve global -> posting PENYESUAIAN", async () => {
    const opLocation = await db.location.create({
      data: {
        kapalId: pusatId,
        kode: `QA9-OP-${suffix.toUpperCase()}`,
        nama: "Rak Opname QA9",
      },
      select: { id: true },
    });
    extraLocationIds.push(opLocation.id);
    const opItem = await db.item.create({
      data: {
        kapalId: pusatId,
        kode: `QA9-OP-${suffix.toUpperCase()}-ITEM`,
        nama: `Barang Opname QA9 ${suffix}`,
        satuan: "pcs",
        stokMinimum: 1,
        locationId: opLocation.id,
        aktif: true,
      },
      select: { id: true },
    });
    extraItemIds.push(opItem.id);
    await db.stockMovement.create({
      data: {
        kapalId: pusatId,
        itemId: opItem.id,
        tipe: "MASUK",
        jumlah: 10,
        refType: "TEST-SEED",
        userId: gudangPusat.id,
        clientUuid: randomUUID(),
      },
    });

    const created = await runOp(
      makeOp("STOCKTAKE_CREATE", { location_id: opLocation.id, notes: "QA9" }),
      gudangPusat,
    );
    expect(created.status).toBe("SUCCESS");
    const sessionId = created.entity_id ?? "";
    if (sessionId) sessionIds.push(sessionId);
    if (created.nomor) nomors.push(created.nomor);

    const session = await db.stocktakeSession.findUniqueOrThrow({
      where: { id: sessionId },
      select: {
        items: {
          select: { itemId: true, systemQtySnapshot: true },
        },
      },
    });
    const target = session.items.find((row) => row.itemId === opItem.id);
    expect(target?.systemQtySnapshot).toBe(10);
    const physicalQty = (target?.systemQtySnapshot ?? 10) - 2;

    const saved = await runOp(
      makeOp("STOCKTAKE_SAVE_COUNTS", {
        session_id: sessionId,
        entries: [{ item_id: opItem.id, counted_qty: physicalQty }],
      }),
      gudangPusat,
    );
    expect(saved.status).toBe("SUCCESS");

    const submitted = await runOp(
      makeOp("STOCKTAKE_SUBMIT", { session_id: sessionId }),
      gudangPusat,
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
    const posted = await runOp(postOp, gudangPusat);
    expect(posted.status).toBe("SUCCESS");
    expect(await stockLib.getStock(opItem.id, pusatId)).toBe(physicalQty);

    const adjustments = await db.stockMovement.findMany({
      where: { refId: sessionId, refType: "STOCKTAKE" },
    });
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0].tipe).toBe("PENYESUAIAN");
    expect(adjustments[0].kapalId).toBe(pusatId);

    const replayed = await runOp(postOp, gudangPusat);
    expect(replayed.status).toBe("SUCCESS");
    expect(
      await db.stockMovement.count({
        where: { refId: sessionId, refType: "STOCKTAKE" },
      }),
    ).toBe(1);
  });

  // Helper item katalog pusat baru dengan stok awal pusat tertentu.
  async function mkPusatItem(
    tag: string,
    opts: { departemen?: string; stokPusat?: number; stokKapalA?: number } = {},
  ): Promise<string> {
    const item = await db.item.create({
      data: {
        kapalId: pusatId,
        kode: `QA9-${tag}-${suffix.toUpperCase()}`,
        nama: `Barang QA9 ${tag} ${suffix}`,
        satuan: "pcs",
        kategori: "QA Fase 3",
        departemen: opts.departemen ?? "UMUM",
        stokMinimum: 1,
        locationId,
        aktif: true,
      },
      select: { id: true },
    });
    extraItemIds.push(item.id);
    const stokPusat = opts.stokPusat ?? 0;
    if (stokPusat > 0) {
      await db.stockMovement.create({
        data: {
          kapalId: pusatId,
          itemId: item.id,
          tipe: "MASUK",
          jumlah: stokPusat,
          refType: "TEST-SEED",
          userId: gudangPusat.id,
          clientUuid: randomUUID(),
        },
      });
    }
    const stokKapalA = opts.stokKapalA ?? 0;
    if (stokKapalA > 0) {
      await db.stockMovement.create({
        data: {
          kapalId: kapalAId,
          itemId: item.id,
          tipe: "MASUK",
          jumlah: stokKapalA,
          refType: "TEST-SEED",
          userId: pemohonA1.id,
          clientUuid: randomUUID(),
        },
      });
    }
    return item.id;
  }

  test("Fase 3: pengiriman parsial bertahap + penerimaan parsial + tutup dengan selisih", async () => {
    const partialItemId = await mkPusatItem("PTL", { stokPusat: 20 });

    const create = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Pengiriman bertahap QA9",
        items: [{ item_id: partialItemId, jumlah: 10 }],
      }),
      pemohonA1,
    );
    expect(create.status).toBe("SUCCESS");
    trackRequest(create);
    const requestId = create.entity_id ?? "";

    expect(
      (
        await runOp(
          makeOp("REQUEST_GUDANG_CHECK", {
            request_id: requestId,
            perlu_pengadaan: false,
            catatan_gudang: "Stok cukup QA9",
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_APPROVE", {
            request_id: requestId,
            keputusan: "DISETUJUI",
            catatan: "Disetujui QA9",
          }),
          approver,
        )
      ).status,
    ).toBe("SUCCESS");

    // Kirim sebagian 4 dari 10: status tetap DISETUJUI (sisa menunggu).
    const ship1 = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: requestId,
        nomor_pengiriman: `SPG-PTL1-${suffix}`,
        items: [{ item_id: partialItemId, jumlah: 4 }],
      }),
      gudangPusat,
    );
    expect(ship1.status).toBe("SUCCESS");
    expect(await stockLib.getStock(partialItemId, pusatId)).toBe(16);
    let stored = await db.goodsRequest.findUnique({
      where: { id: requestId },
      select: {
        status: true,
        items: { select: { jumlahDikeluarkan: true, jumlahDiterima: true } },
      },
    });
    expect(stored?.status).toBe("DISETUJUI");
    expect(stored?.items[0].jumlahDikeluarkan).toBe(4);

    // Kirim lanjutan 6: kini tuntas terkirim -> DIKELUARKAN.
    const ship2 = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: requestId,
        nomor_pengiriman: `SPG-PTL2-${suffix}`,
        items: [{ item_id: partialItemId, jumlah: 6 }],
      }),
      gudangPusat,
    );
    expect(ship2.status).toBe("SUCCESS");
    expect(await stockLib.getStock(partialItemId, pusatId)).toBe(10);
    stored = await db.goodsRequest.findUnique({
      where: { id: requestId },
      select: {
        status: true,
        items: { select: { jumlahDikeluarkan: true, jumlahDiterima: true } },
      },
    });
    expect(stored?.status).toBe("DIKELUARKAN");
    expect(stored?.items[0].jumlahDikeluarkan).toBe(10);

    // Tidak bisa kirim lagi (sisa 0).
    const ship3 = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: requestId,
        items: [{ item_id: partialItemId, jumlah: 1 }],
      }),
      gudangPusat,
    );
    expect(ship3.status).toBe("CONFLICT");

    // Kru tidak boleh konfirmasi terima (Fase 4).
    const kruRecv = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", {
        request_id: requestId,
        items: [{ item_id: partialItemId, jumlah_diterima: 3 }],
      }),
      pemohonA2,
    );
    expect(kruRecv.status).toBe("CONFLICT");

    // Terima parsial 3 oleh koordinator: belum SELESAI, stok kapal += 3.
    const recv1 = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", {
        request_id: requestId,
        items: [{ item_id: partialItemId, jumlah_diterima: 3 }],
      }),
      pemohonA1,
    );
    expect(recv1.status).toBe("SUCCESS");
    expect(await stockLib.getStock(partialItemId, kapalAId)).toBe(3);
    stored = await db.goodsRequest.findUnique({
      where: { id: requestId },
      select: {
        status: true,
        items: {
          select: { jumlahDikeluarkan: true, jumlahDiterima: true },
        },
      },
    });
    expect(stored?.status).toBe("DIKELUARKAN");
    expect(stored?.items[0].jumlahDiterima).toBe(3);

    // Terima melebihi sisa terkirim-belumsampai (7) ditolak.
    const overRecv = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", {
        request_id: requestId,
        items: [{ item_id: partialItemId, jumlah_diterima: 8 }],
      }),
      pemohonA1,
    );
    expect(overRecv.status).toBe("CONFLICT");
    expect(await stockLib.getStock(partialItemId, kapalAId)).toBe(3);

    // Terima 5 lalu tutup dengan selisih 2: SELESAI, selisih di audit.
    const recv2 = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", {
        request_id: requestId,
        items: [{ item_id: partialItemId, jumlah_diterima: 5 }],
        selesaikan_dengan_selisih: true,
      }),
      pemohonA1,
    );
    expect(recv2.status).toBe("SUCCESS");
    expect(await stockLib.getStock(partialItemId, kapalAId)).toBe(8);
    const storedFinal = await db.goodsRequest.findUnique({
      where: { id: requestId },
      select: {
        status: true,
        diterimaPada: true,
        items: { select: { jumlahDiterima: true } },
      },
    });
    expect(storedFinal?.status).toBe("SELESAI");
    expect(storedFinal?.diterimaPada).not.toBeNull();
    expect(storedFinal?.items[0].jumlahDiterima).toBe(8);

    const audits = await db.auditLog.findMany({
      where: {
        entityType: "REQUEST",
        entityId: requestId,
        action: "REQUEST_RECEIPT_CONFIRMED",
      },
      orderBy: { createdAt: "asc" },
      select: { metadata: true },
    });
    const lastMeta = audits[audits.length - 1].metadata as {
      selisih: { kode: string; selisih: number }[];
      selesaikanDenganSelisih: boolean;
    };
    expect(lastMeta.selesaikanDenganSelisih).toBe(true);
    expect(lastMeta.selisih).toHaveLength(1);
    expect(lastMeta.selisih[0].selisih).toBe(2);
  });

  test("Fase 4: departemen hanya filter tampilan — lintas departemen tetap boleh order/pakai", async () => {
    const engineItemId = await mkPusatItem("ENG", {
      departemen: "ENGINE",
      stokPusat: 5,
      stokKapalA: 3,
    });
    const deckItemId = await mkPusatItem("DCK", {
      departemen: "DECK",
      stokPusat: 5,
      stokKapalA: 3,
    });
    const pemohonEngine = { ...pemohonA1, departemen: "ENGINE" };

    const deckOrder = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Order deck oleh engine QA9 (Fase 4 boleh)",
        items: [{ item_id: deckItemId, jumlah: 1 }],
      }),
      pemohonEngine,
    );
    expect(deckOrder.status).toBe("SUCCESS");
    trackRequest(deckOrder);

    const engineOrder = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Order engine QA9",
        items: [{ item_id: engineItemId, jumlah: 1 }],
      }),
      pemohonEngine,
    );
    expect(engineOrder.status).toBe("SUCCESS");
    trackRequest(engineOrder);

    const deckConsume = await runOp(
      makeOp("VESSEL_CONSUME", {
        item_id: deckItemId,
        jumlah: 1,
        keperluan: "Pakai deck oleh engine QA9 (Fase 4 boleh)",
        dipakai_oleh: "Kru Engine QA9",
      }),
      pemohonEngine,
    );
    expect(deckConsume.status).toBe("SUCCESS");
    expect(await stockLib.getStock(deckItemId, kapalAId)).toBe(2);

    const engineConsume = await runOp(
      makeOp("VESSEL_CONSUME", {
        item_id: engineItemId,
        jumlah: 1,
        keperluan: "Pakai engine QA9",
        dipakai_oleh: "Masinis QA9",
      }),
      pemohonEngine,
    );
    expect(engineConsume.status).toBe("SUCCESS");

    // Pemohon tanpa departemen (semua) tetap boleh memakai barang deck.
    const deckConsumeAny = await runOp(
      makeOp("VESSEL_CONSUME", {
        item_id: deckItemId,
        jumlah: 1,
        keperluan: "Pakai deck QA9",
        dipakai_oleh: "ABK Deck QA9",
      }),
      pemohonA2,
    );
    expect(deckConsumeAny.status).toBe("SUCCESS");
  });

  test("Fase 3: kedaluwarsa & nomor batch pada barang masuk memperbarui item", async () => {
    const expiryItemId = await mkPusatItem("EXP", { stokPusat: 2 });
    const before = await stockLib.getStock(expiryItemId, pusatId);
    const receipt = await runOp(
      makeOp("GOODS_RECEIPT_CREATE", {
        nomor_surat: `QA9-EXP-${suffix}`,
        tanggal: "2026-12-13",
        pengirim: "PT QA9 Exp",
        items: [
          {
            item_id: expiryItemId,
            jumlah: 4,
            nomor_batch: "LOT-QA9-1",
            tanggal_kedaluwarsa: "2027-06-30",
          },
        ],
      }),
      gudangPusat,
    );
    expect(receipt.status).toBe("SUCCESS");
    if (receipt.entity_id) receiptIds.push(receipt.entity_id);
    if (receipt.nomor) nomors.push(receipt.nomor);
    expect(await stockLib.getStock(expiryItemId, pusatId)).toBe(before + 4);

    const lines = await db.goodsReceiptItem.findMany({
      where: { receiptId: receipt.entity_id ?? "", itemId: expiryItemId },
      select: { nomorBatch: true, tanggalKedaluwarsa: true },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0].nomorBatch).toBe("LOT-QA9-1");
    expect(lines[0].tanggalKedaluwarsa?.toISOString().slice(0, 10)).toBe(
      "2027-06-30",
    );
    const itemNow = await db.item.findUnique({
      where: { id: expiryItemId },
      select: { tanggalKedaluwarsa: true },
    });
    expect(itemNow?.tanggalKedaluwarsa?.toISOString().slice(0, 10)).toBe(
      "2027-06-30",
    );
  });

  test("Fase 3: peminjaman tools tercatat tanpa mengubah ledger; kembali menutup pinjaman", async () => {
    const toolItemId = await mkPusatItem("TOL", { stokKapalA: 2 });

    const loan1 = await runOp(
      makeOp("TOOL_LOAN_CREATE", {
        item_id: toolItemId,
        dipinjam_oleh: "Masinis Jaga QA9",
        keperluan: "Perbaikan pompa QA9",
      }),
      pemohonA1,
    );
    expect(loan1.status).toBe("SUCCESS");
    const loan1Id = loan1.entity_id ?? "";

    const loan2 = await runOp(
      makeOp("TOOL_LOAN_CREATE", {
        item_id: toolItemId,
        dipinjam_oleh: "ABK Deck QA9",
      }),
      pemohonA2,
    );
    expect(loan2.status).toBe("SUCCESS");

    // Kedua tool sedang dipinjam: tidak ada yang tersedia lagi.
    const loan3 = await runOp(
      makeOp("TOOL_LOAN_CREATE", {
        item_id: toolItemId,
        dipinjam_oleh: "Kru Ketiga QA9",
      }),
      pemohonA1,
    );
    expect(loan3.status).toBe("CONFLICT");

    // Ledger stok kapal TIDAK berubah oleh peminjaman.
    expect(await stockLib.getStock(toolItemId, kapalAId)).toBe(2);

    // Gudang pusat tidak dapat meminjamkan (kapal operasional saja).
    const wrongRole = await runOp(
      makeOp("TOOL_LOAN_CREATE", {
        item_id: toolItemId,
        dipinjam_oleh: "Petugas Pusat QA9",
      }),
      gudangPusat,
    );
    expect(wrongRole.status).toBe("CONFLICT");

    // Kapal lain tidak dapat mengembalikan pinjaman Kapal A.
    const wrongShipReturn = await runOp(
      makeOp("TOOL_LOAN_RETURN", { loan_id: loan1Id }),
      pemohonB,
    );
    expect(wrongShipReturn.status).toBe("CONFLICT");

    const returned = await runOp(
      makeOp("TOOL_LOAN_RETURN", { loan_id: loan1Id }),
      pemohonA2,
    );
    expect(returned.status).toBe("SUCCESS");
    const loanRow = await db.toolLoan.findUnique({
      where: { id: loan1Id },
      select: { tanggalKembali: true },
    });
    expect(loanRow?.tanggalKembali).not.toBeNull();

    // Kembali lagi -> CONFLICT (sudah kembali).
    const returnedAgain = await runOp(
      makeOp("TOOL_LOAN_RETURN", { loan_id: loan1Id }),
      pemohonA1,
    );
    expect(returnedAgain.status).toBe("CONFLICT");

    // Setelah satu kembali, tool yang sama dapat dipinjam lagi.
    const loanAgain = await runOp(
      makeOp("TOOL_LOAN_CREATE", {
        item_id: toolItemId,
        dipinjam_oleh: "Masinis Jaga QA9",
      }),
      pemohonA1,
    );
    expect(loanAgain.status).toBe("SUCCESS");
  });

  test("Fase 3: transfer stok antar-kapal & retur ke pusat berpasangan dalam satu transaksi", async () => {
    const transferItemId = await mkPusatItem("TRF", {
      stokPusat: 1,
      stokKapalA: 6,
    });

    const toB = await runOp(
      makeOp("STOCK_TRANSFER", {
        item_id: transferItemId,
        jumlah: 2,
        tujuan_kapal_id: kapalBId,
        keperluan: "Pinjam antar kapal QA9",
      }),
      pemohonA1,
    );
    expect(toB.status).toBe("SUCCESS");
    expect(await stockLib.getStock(transferItemId, kapalAId)).toBe(4);
    expect(await stockLib.getStock(transferItemId, kapalBId)).toBe(2);
    expect(await stockLib.getStock(transferItemId, pusatId)).toBe(1);

    const pair = await db.stockMovement.findMany({
      where: { itemId: transferItemId, refType: "TRANSFER" },
      select: { kapalId: true, tipe: true },
    });
    expect(pair).toHaveLength(2);

    // Retur ke Gudang Pusat menambah saldo pusat pada transaksi yang sama.
    const toPusat = await runOp(
      makeOp("STOCK_TRANSFER", {
        item_id: transferItemId,
        jumlah: 1,
        tujuan_kapal_id: pusatId,
        keperluan: "Retur kelebihan QA9",
      }),
      pemohonA1,
    );
    expect(toPusat.status).toBe("SUCCESS");
    expect(await stockLib.getStock(transferItemId, kapalAId)).toBe(3);
    expect(await stockLib.getStock(transferItemId, pusatId)).toBe(2);

    // Melebihi stok kapal ditolak; tujuan = kapal sendiri ditolak.
    const over = await runOp(
      makeOp("STOCK_TRANSFER", {
        item_id: transferItemId,
        jumlah: 99,
        tujuan_kapal_id: kapalBId,
      }),
      pemohonA1,
    );
    expect(over.status).toBe("CONFLICT");
    const selfDest = await runOp(
      makeOp("STOCK_TRANSFER", {
        item_id: transferItemId,
        jumlah: 1,
        tujuan_kapal_id: kapalAId,
      }),
      pemohonA1,
    );
    expect(selfDest.status).toBe("CONFLICT");
    expect(await stockLib.getStock(transferItemId, kapalAId)).toBe(3);
  });

  test("Fase 3: opname kapal oleh pemohon — hitung stok kapalnya, posting oleh pembuat sesi", async () => {
    const shipItemId = await mkPusatItem("SOP", {
      stokPusat: 5,
      stokKapalA: 7,
    });

    const created = await runOp(
      makeOp("STOCKTAKE_CREATE", { notes: "Opname kapal QA9" }),
      pemohonA1,
    );
    expect(created.status).toBe("SUCCESS");
    const sessionId = created.entity_id ?? "";
    if (sessionId) sessionIds.push(sessionId);
    if (created.nomor) nomors.push(created.nomor);

    const session = await db.stocktakeSession.findUniqueOrThrow({
      where: { id: sessionId },
      select: {
        kapalId: true,
        items: { select: { itemId: true, systemQtySnapshot: true } },
      },
    });
    expect(session.kapalId).toBe(kapalAId);
    const target = session.items.find((row) => row.itemId === shipItemId);
    expect(target?.systemQtySnapshot).toBe(7);

    // Fisik kurang 2 dari sistem.
    expect(
      (
        await runOp(
          makeOp("STOCKTAKE_SAVE_COUNTS", {
            session_id: sessionId,
            entries: session.items.map((row) => ({
              item_id: row.itemId,
              counted_qty:
                row.itemId === shipItemId ? 5 : row.systemQtySnapshot,
            })),
          }),
          pemohonA1,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("STOCKTAKE_SUBMIT", { session_id: sessionId }),
          pemohonA1,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("STOCKTAKE_APPROVE", {
            session_id: sessionId,
            keputusan: "DISETUJUI",
            catatan: "Disetujui kantor QA9",
          }),
          approver,
        )
      ).status,
    ).toBe("SUCCESS");

    // Kru kapal lain (bukan pembuat) tidak boleh memposting sesi ini.
    const wrongPoster = await runOp(
      makeOp("STOCKTAKE_POST", { session_id: sessionId }),
      pemohonA2,
    );
    expect(wrongPoster.status).toBe("CONFLICT");

    const posted = await runOp(
      makeOp("STOCKTAKE_POST", { session_id: sessionId }),
      pemohonA1,
    );
    expect(posted.status).toBe("SUCCESS");
    expect(await stockLib.getStock(shipItemId, kapalAId)).toBe(5);
    expect(await stockLib.getStock(shipItemId, pusatId)).toBe(5);

    const adjustments = await db.stockMovement.findMany({
      where: { refId: sessionId, refType: "STOCKTAKE" },
      select: { kapalId: true, tipe: true, itemId: true },
    });
    const mine = adjustments.filter((row) => row.itemId === shipItemId);
    expect(mine).toHaveLength(1);
    expect(mine[0].kapalId).toBe(kapalAId);
  });

  test("Fase 4: usulan kru -> final koordinator -> baris bebas tertaut/tergabung -> terima; duplikat master & stok awal", async () => {
    const fItemId = await mkPusatItem("F4", { stokPusat: 10 });

    // Kru tidak boleh membuat order resmi langsung.
    const kruDirect = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Kru coba order langsung QA9",
        items: [{ item_id: fItemId, jumlah: 1 }],
      }),
      pemohonA2,
    );
    expect(kruDirect.status).toBe("CONFLICT");

    // Kru membuat usulan: 1 katalog + 1 baris bebas.
    const proposal = await runOp(
      makeOp("PROPOSAL_CREATE", {
        keperluan: "Usulan baut QA9",
        nama_mesin: "Main Engine No. 1",
        items: [
          { item_id: fItemId, jumlah: 2, catatan: "Untuk overhaul" },
          {
            nama_bebas: "Baut Set QA9",
            ukuran_bebas: "M12 x 50",
            satuan_bebas: "pcs",
            jumlah: 4,
          },
        ],
      }),
      pemohonA2,
    );
    expect(proposal.status).toBe("SUCCESS");
    const proposalId = proposal.entity_id ?? "";
    proposalIds.push(proposalId);
    const freeLine = await db.shipProposalItem.findFirstOrThrow({
      where: { proposalId, itemId: null },
      select: { id: true },
    });

    // Finalisasi: kru dan koordinator kapal lain ditolak; koordinator sendiri bisa.
    expect(
      (
        await runOp(
          makeOp("PROPOSAL_FINALIZE", { proposal_id: proposalId }),
          pemohonA2,
        )
      ).status,
    ).toBe("CONFLICT");
    expect(
      (
        await runOp(
          makeOp("PROPOSAL_FINALIZE", { proposal_id: proposalId }),
          pemohonB,
        )
      ).status,
    ).toBe("CONFLICT");
    const finalized = await runOp(
      makeOp("PROPOSAL_FINALIZE", {
        proposal_id: proposalId,
        catatan_final: "Sesuai usulan QA9",
        adjustments: [
          { proposal_item_id: freeLine.id, jumlah_final: 4 },
        ],
      }),
      pemohonA1,
    );
    expect(finalized.status).toBe("SUCCESS");
    const proposalRow = await db.shipProposal.findUniqueOrThrow({
      where: { id: proposalId },
      select: { status: true, finalRequestId: true },
    });
    expect(proposalRow.status).toBe("DIFINALKAN");
    const finalRequestId = proposalRow.finalRequestId ?? "";
    trackRequest({ entity_id: finalRequestId, nomor: finalized.nomor });
    const requestItemsBefore = await db.requestItem.findMany({
      where: { requestId: finalRequestId },
      select: { itemId: true, jumlahDiminta: true },
    });
    expect(requestItemsBefore).toHaveLength(2);

    // Cek gudang tanpa menautkan baris bebas -> CONFLICT.
    expect(
      (
        await runOp(
          makeOp("REQUEST_GUDANG_CHECK", {
            request_id: finalRequestId,
            perlu_pengadaan: false,
            catatan_gudang: "Coba cek tanpa taut QA9",
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("CONFLICT");

    // Tautkan baris bebas ke item katalog yang sudah ada pada order sama:
    // harus TERGABUNG (2 + 4 = 6), bukan error unique.
    const freeRequestLine = await db.requestItem.findFirstOrThrow({
      where: { requestId: finalRequestId, itemId: null },
      select: { id: true },
    });
    const checked = await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: finalRequestId,
        perlu_pengadaan: false,
        catatan_gudang: "Baris bebas digabung QA9",
        estimasi_tersedia_pada: "2026-12-20",
        links: [
          { request_item_id: freeRequestLine.id, item_id: fItemId },
        ],
      }),
      gudangPusat,
    );
    expect(checked.status).toBe("SUCCESS");
    const mergedItems = await db.requestItem.findMany({
      where: { requestId: finalRequestId },
      select: { itemId: true, jumlahDiminta: true },
    });
    expect(mergedItems).toHaveLength(1);
    expect(mergedItems[0].jumlahDiminta).toBe(6);
    expect(
      await db.auditLog.count({
        where: { entityId: finalRequestId, action: "REQUEST_ITEM_MERGED" },
      }),
    ).toBe(1);

    expect(
      (
        await runOp(
          makeOp("REQUEST_APPROVE", {
            request_id: finalRequestId,
            keputusan: "DISETUJUI",
            catatan: "Disetujui QA9",
          }),
          approver,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_ISSUE", {
            request_id: finalRequestId,
            items: [{ item_id: fItemId, jumlah: 6 }],
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_CONFIRM_RECEIPT", {
            request_id: finalRequestId,
          }),
          pemohonA1,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(await stockLib.getStock(fItemId, kapalAId)).toBe(6);

    // Duplikat master persis (nama+ukuran+satuan) ditolak server.
    const fItem = await db.item.findUniqueOrThrow({
      where: { id: fItemId },
      select: { nama: true, spesifikasi: true, satuan: true },
    });
    const dupCreate = await runOp(
      makeOp("ITEM_CREATE", {
        nama: fItem.nama,
        spesifikasi: fItem.spesifikasi ?? "",
        satuan: fItem.satuan,
        kategori: "QA Fase 4",
        stokMinimum: 1,
      }),
      gudangPusat,
    );
    expect(dupCreate.status).toBe("CONFLICT");

    // Kode tidak dapat diubah lewat update.
    const kodeChange = await runOp(
      makeOp("ITEM_UPDATE", {
        id: fItemId,
        kode: "BRG-99999",
        nama: fItem.nama,
        spesifikasi: fItem.spesifikasi ?? "",
        satuan: fItem.satuan,
        stokMinimum: 1,
      }),
      gudangPusat,
    );
    expect(kodeChange.status).toBe("CONFLICT");

    // Stok awal: kru ditolak, koordinator bisa sekali, kedua kali CONFLICT.
    const initItemId = await mkPusatItem("F4I", { stokPusat: 0 });
    expect(
      (
        await runOp(
          makeOp("VESSEL_STOCK_INITIAL", {
            items: [{ item_id: initItemId, jumlah: 3 }],
          }),
          pemohonA2,
        )
      ).status,
    ).toBe("CONFLICT");
    expect(
      (
        await runOp(
          makeOp("VESSEL_STOCK_INITIAL", {
            items: [{ item_id: initItemId, jumlah: 3 }],
          }),
          pemohonA1,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(await stockLib.getStock(initItemId, kapalAId)).toBe(3);
    expect(
      (
        await runOp(
          makeOp("VESSEL_STOCK_INITIAL", {
            items: [{ item_id: initItemId, jumlah: 1 }],
          }),
          pemohonA1,
        )
      ).status,
    ).toBe("CONFLICT");

    // Tolak usulan oleh koordinator, lalu finalisasi sesudahnya ditolak.
    const proposal2 = await runOp(
      makeOp("PROPOSAL_CREATE", {
        keperluan: "Usulan yang ditolak QA9",
        items: [{ item_id: fItemId, jumlah: 1 }],
      }),
      pemohonA2,
    );
    expect(proposal2.status).toBe("SUCCESS");
    const proposal2Id = proposal2.entity_id ?? "";
    proposalIds.push(proposal2Id);
    expect(
      (
        await runOp(
          makeOp("PROPOSAL_REJECT", {
            proposal_id: proposal2Id,
            catatan: "Stok kapal masih ada QA9",
          }),
          pemohonA1,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("PROPOSAL_FINALIZE", { proposal_id: proposal2Id }),
          pemohonA1,
        )
      ).status,
    ).toBe("CONFLICT");

    // Baris bebas -> buat master baru saat cek gudang.
    const bebasBaruNama = `Barang Bebas QA9 ${suffix}`;
    const proposal3 = await runOp(
      makeOp("PROPOSAL_CREATE", {
        keperluan: "Usulan barang baru QA9",
        items: [
          {
            nama_bebas: bebasBaruNama,
            ukuran_bebas: "Ukuran 7",
            satuan_bebas: "pcs",
            jumlah: 2,
          },
        ],
      }),
      pemohonA2,
    );
    expect(proposal3.status).toBe("SUCCESS");
    const proposal3Id = proposal3.entity_id ?? "";
    proposalIds.push(proposal3Id);
    const finalized3 = await runOp(
      makeOp("PROPOSAL_FINALIZE", { proposal_id: proposal3Id }),
      pemohonA1,
    );
    expect(finalized3.status).toBe("SUCCESS");
    const proposal3Row = await db.shipProposal.findUniqueOrThrow({
      where: { id: proposal3Id },
      select: { finalRequestId: true },
    });
    trackRequest({
      entity_id: proposal3Row.finalRequestId ?? "",
      nomor: finalized3.nomor,
    });
    const freeLine3 = await db.requestItem.findFirstOrThrow({
      where: { requestId: proposal3Row.finalRequestId ?? "", itemId: null },
      select: { id: true },
    });
    const checked3 = await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: proposal3Row.finalRequestId ?? "",
        perlu_pengadaan: true,
        catatan_gudang: "Barang baru dibuatkan master QA9",
        links: [
          {
            request_item_id: freeLine3.id,
            item_baru: {
              nama: bebasBaruNama,
              spesifikasi: "Ukuran 7",
              satuan: "pcs",
              kategori: "QA Fase 4",
              stokMinimum: 1,
            },
          },
        ],
      }),
      gudangPusat,
    );
    expect(checked3.status).toBe("SUCCESS");
    const createdMaster = await db.item.findFirst({
      where: { nama: bebasBaruNama, kapalId: pusatId },
      select: { id: true },
    });
    expect(createdMaster?.id).toBeTruthy();
    if (createdMaster?.id) extraItemIds.push(createdMaster.id);
  });

  // Timeout khusus lebih panjang: skenario ini ~20 operasi sinkron berurutan.
  test("Fase 5: pengadaan 3 tahap saat stok pusat kosong — urutan tahap, otomatis Tersedia dari Barang Masuk, notif pusat ≤1 & kapal ≥4", { timeout: 300_000 }, async () => {
    expect(handlers.OPERATION_ROLES.REQUEST_PENGADAAN_UPDATE).toEqual([
      "GUDANG",
      "APPROVER",
    ]);

    // Item khusus QA5 dengan stok pusat awal 0.
    const item5 = await db.item.create({
      data: {
        kapalId: pusatId,
        kode: `QA5-${suffix.toUpperCase()}-ITEM`,
        nama: `Barang Pengadaan QA5 ${suffix}`,
        satuan: "pcs",
        kategori: "QA",
        stokMinimum: 2,
        aktif: true,
      },
      select: { id: true, kode: true },
    });
    extraItemIds.push(item5.id);

    const req = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Barang habis di pusat QA5",
        items: [{ item_id: item5.id, jumlah: 3 }],
      }),
      pemohonA1,
    );
    expect(req.status).toBe("SUCCESS");
    trackRequest(req);

    // Tahap 1 otomatis: cek gudang Perlu Pengadaan membuka PENGAJUAN.
    const checked = await runOp(
      makeOp("REQUEST_GUDANG_CHECK", {
        request_id: req.entity_id,
        perlu_pengadaan: true,
        catatan_gudang: "Stok pusat kosong QA5",
      }),
      gudangPusat,
    );
    expect(checked.status).toBe("SUCCESS");
    expect(
      (
        await db.goodsRequest.findUnique({
          where: { id: req.entity_id ?? "" },
          select: { pengadaanStatus: true },
        })
      )?.pengadaanStatus,
    ).toBe("PENGAJUAN");

    // Lompat tahap ditolak (PENGAJUAN -> PENGIRIMAN_KE_GUDANG).
    const skipped = await runOp(
      makeOp("REQUEST_PENGADAAN_UPDATE", {
        request_id: req.entity_id,
        tahap: "PENGIRIMAN_KE_GUDANG",
      }),
      gudangPusat,
    );
    expect(skipped.status).toBe("CONFLICT");

    // Tahap 2 oleh approver kantor (global) dengan nomor PO.
    const purchasing = await runOp(
      makeOp("REQUEST_PENGADAAN_UPDATE", {
        request_id: req.entity_id,
        tahap: "PURCHASING",
        nomor_po: `PO-QA5-${suffix}`,
        catatan_pengadaan: "Pesan ke vendor QA5",
      }),
      approver,
    );
    expect(purchasing.status).toBe("SUCCESS");
    expect(
      (
        await db.goodsRequest.findUnique({
          where: { id: req.entity_id ?? "" },
          select: { pengadaanStatus: true, nomorPo: true },
        })
      )?.pengadaanStatus,
    ).toBe("PURCHASING");

    // Approver terikat kapal tidak boleh menggerakkan tahap.
    const boundAttempt = await runOp(
      makeOp("REQUEST_PENGADAAN_UPDATE", {
        request_id: req.entity_id,
        tahap: "PENGIRIMAN_KE_GUDANG",
      }),
      approverBound,
    );
    expect(boundAttempt.status).toBe("CONFLICT");

    // Tahap 3 oleh gudang pusat: vendor mengirim ke gudang darat.
    const shipping = await runOp(
      makeOp("REQUEST_PENGADAAN_UPDATE", {
        request_id: req.entity_id,
        tahap: "PENGIRIMAN_KE_GUDANG",
        catatan_pengadaan: "Vendor kirim QA5",
      }),
      gudangPusat,
    );
    expect(shipping.status).toBe("SUCCESS");

    // Barang Masuk supplier: stok pusat bertambah dan tahap otomatis
    // menjadi TERSEDIA_DI_GUDANG.
    const receipt = await runOp(
      makeOp("GOODS_RECEIPT_CREATE", {
        nomor_surat: `QA5-GR-${suffix}`,
        tanggal: "2026-12-14",
        pengirim: "PT QA5",
        items: [{ item_id: item5.id, jumlah: 3 }],
      }),
      gudangPusat,
    );
    expect(receipt.status).toBe("SUCCESS");
    if (receipt.entity_id) receiptIds.push(receipt.entity_id);
    if (receipt.nomor) nomors.push(receipt.nomor);
    expect(await stockLib.getStock(item5.id, pusatId)).toBe(3);
    expect(
      (
        await db.goodsRequest.findUnique({
          where: { id: req.entity_id ?? "" },
          select: { pengadaanStatus: true },
        })
      )?.pengadaanStatus,
    ).toBe("TERSEDIA_DI_GUDANG");
    const tersediaNotif = await db.notification.findFirst({
      where: {
        userId: pemohonA1.id,
        pesan: { contains: "tersedia di Gudang Pusat" },
      },
      select: { id: true },
    });
    expect(tersediaNotif).toBeTruthy();

    // Approve + kirim: stok pusat 3 -> 0 melintasi batas kritis ≤1 dan
    // stok minimum sekaligus (satu notif gabungan, approver ikut menerima).
    const approved = await runOp(
      makeOp("REQUEST_APPROVE", {
        request_id: req.entity_id,
        keputusan: "DISETUJUI",
        catatan: "Disetujui QA5",
      }),
      approver,
    );
    expect(approved.status).toBe("SUCCESS");
    const shipped = await runOp(
      makeOp("REQUEST_ISSUE", {
        request_id: req.entity_id,
        items: [{ item_id: item5.id, jumlah: 3 }],
      }),
      gudangPusat,
    );
    expect(shipped.status).toBe("SUCCESS");
    expect(await stockLib.getStock(item5.id, pusatId)).toBe(0);
    const kritisNotif = await db.notification.findFirst({
      where: {
        userId: approver.id,
        pesan: { contains: "batas kritis" },
      },
      select: { id: true },
    });
    expect(kritisNotif).toBeTruthy();

    const confirmed = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: req.entity_id }),
      pemohonA1,
    );
    expect(confirmed.status).toBe("SUCCESS");
    expect(await stockLib.getStock(item5.id, kapalAId)).toBe(3);

    // Order kedua (stok kini tersedia): terima 2 lagi membuat stok kapal
    // melintasi batas 4 -> notif anti-menumpuk ke koordinator kapal.
    const receipt2 = await runOp(
      makeOp("GOODS_RECEIPT_CREATE", {
        nomor_surat: `QA5-GR2-${suffix}`,
        tanggal: "2026-12-14",
        pengirim: "PT QA5",
        items: [{ item_id: item5.id, jumlah: 2 }],
      }),
      gudangPusat,
    );
    expect(receipt2.status).toBe("SUCCESS");
    if (receipt2.entity_id) receiptIds.push(receipt2.entity_id);
    if (receipt2.nomor) nomors.push(receipt2.nomor);
    const req2 = await runOp(
      makeOp("REQUEST_CREATE", {
        keperluan: "Order kedua QA5",
        items: [{ item_id: item5.id, jumlah: 2 }],
      }),
      pemohonA1,
    );
    expect(req2.status).toBe("SUCCESS");
    trackRequest(req2);
    expect(
      (
        await runOp(
          makeOp("REQUEST_GUDANG_CHECK", {
            request_id: req2.entity_id,
            perlu_pengadaan: false,
            catatan_gudang: "Cukup QA5",
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_APPROVE", {
            request_id: req2.entity_id,
            keputusan: "DISETUJUI",
            catatan: "Setuju QA5",
          }),
          approver,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_ISSUE", {
            request_id: req2.entity_id,
            items: [{ item_id: item5.id, jumlah: 2 }],
          }),
          gudangPusat,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(
      (
        await runOp(
          makeOp("REQUEST_CONFIRM_RECEIPT", {
            request_id: req2.entity_id,
          }),
          pemohonA1,
        )
      ).status,
    ).toBe("SUCCESS");
    expect(await stockLib.getStock(item5.id, kapalAId)).toBe(5);
    const numpukNotif = await db.notification.findFirst({
      where: {
        userId: pemohonA1.id,
        pesan: { contains: "menumpuk" },
      },
      select: { id: true },
    });
    expect(numpukNotif).toBeTruthy();
  });
});
