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

  type QaUser = {
    id: string;
    nama: string;
    username: string;
    role: string;
    kapalId: string | null;
  };
  let pemintaA1!: QaUser;
  let pemintaA2!: QaUser;
  let pemintaB!: QaUser;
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

    pemintaA1 = (await mkUser(`qa9pa1_${suffix}`, "QA Peminta A1", "PEMINTA", kapalAId)) as QaUser;
    pemintaA2 = (await mkUser(`qa9pa2_${suffix}`, "QA Peminta A2", "PEMINTA", kapalAId)) as QaUser;
    pemintaB = (await mkUser(`qa9pb_${suffix}`, "QA Peminta B", "PEMINTA", kapalBId)) as QaUser;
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
    await db.goodsReceipt.deleteMany({ where: { id: { in: receiptIds } } });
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
    expect(handlers.OPERATION_ROLES.REQUEST_CREATE).toEqual(["PEMINTA"]);
    expect(handlers.OPERATION_ROLES.USER_CREATE).toEqual(["ADMIN"]);
    expect(handlers.OPERATION_ROLES.KAPAL_CREATE).toEqual(["ADMIN"]);
    expect(handlers.OPERATION_ROLES.ITEM_CREATE).toEqual([
      "ADMIN",
      "GUDANG",
    ]);
    expect(handlers.OPERATION_ROLES.STOCKTAKE_POST).toEqual(["GUDANG"]);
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
      pemintaA1,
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

    // Kru lain di kapal yang sama yang mengonfirmasi terima.
    const confirmOp = makeOp("REQUEST_CONFIRM_RECEIPT", {
      request_id: create.entity_id,
    });
    const confirmed = await runOp(confirmOp, pemintaA2);
    expect(confirmed.status).toBe("SUCCESS");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(shipBefore + 2);
    expect(await stockLib.getStock(itemId, pusatId)).toBe(pusatBefore - 2);
    const afterReceive = await db.goodsRequest.findUnique({
      where: { id: create.entity_id ?? "" },
      select: { status: true, diterimaPada: true, diterimaOlehId: true },
    });
    expect(afterReceive?.status).toBe("SELESAI");
    expect(afterReceive?.diterimaOlehId).toBe(pemintaA2.id);
    expect(afterReceive?.diterimaPada).not.toBeNull();
    expect(
      await db.stockMovement.count({
        where: { refId: create.entity_id ?? "", refType: "REQUEST_RECEIVE" },
      }),
    ).toBe(1);

    // Konfirmasi kedua (operasi baru) ditolak tanpa MASUK ganda.
    const confirmAgain = await runOp(
      makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: create.entity_id }),
      pemintaA1,
    );
    expect(confirmAgain.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(shipBefore + 2);

    // Replay operasi konfirmasi yang sama persis: hasil registry, tanpa ganda.
    const replayed = await runOp(confirmOp, pemintaA2);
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
      pemintaA1,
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
      pemintaA1,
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
      pemintaB,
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
          pemintaB,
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
      pemintaA1,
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
      pemintaB,
    );
    expect(crossConfirm.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0);

    expect(
      (
        await runOp(
          makeOp("REQUEST_CONFIRM_RECEIPT", { request_id: reqA.entity_id }),
          pemintaA1,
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
      pemintaA1,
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
      pemintaA1,
    );
    expect(over.status).toBe("CONFLICT");
    expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0 - 1);

    // Gudang pusat bukan pemakai kapal: handler menolak role selain PEMINTA.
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
        pemintaB,
      );
      expect(consumedB.status).toBe("SUCCESS");
      expect(await stockLib.getStock(itemId, kapalBId)).toBe(stockB0 - 1);
      expect(await stockLib.getStock(itemId, kapalAId)).toBe(stockA0 - 1);
    }
  });

  test("USER_CREATE Model B: peminta kapal operasional, gudang hanya pusat, approver/admin hanya global", async () => {
    const base = { nama: "QA User Baru", password: "qa-pass-123" };

    const pemintaNoKapal = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un1_${suffix}`,
        role: "PEMINTA",
      }),
      admin,
    );
    expect(pemintaNoKapal.status).toBe("CONFLICT");

    const pemintaPusat = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un2_${suffix}`,
        role: "PEMINTA",
        kapalId: pusatId,
      }),
      admin,
    );
    expect(pemintaPusat.status).toBe("CONFLICT");

    const pemintaOk = await runOp(
      makeOp("USER_CREATE", {
        ...base,
        username: `qa9un3_${suffix}`,
        role: "PEMINTA",
        kapalId: kapalAId,
      }),
      admin,
    );
    expect(pemintaOk.status).toBe("SUCCESS");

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
});
