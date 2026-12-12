import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcrypt";

const prisma = new PrismaClient();

// Kata sandi awal semua akun seed — wajib diganti dengan akun asli di production.
const DEFAULT_PASSWORD = "swmskapal1";

const seedKapals: { kode: string; nama: string }[] = [
  { kode: "KPL-A", nama: "Kapal A" },
  { kode: "KPL-B", nama: "Kapal B" },
];

// kapalKode: kode kapal tempat pengguna terikat; null = global (semua kapal).
const seedUsers: {
  nama: string;
  username: string;
  role: Role;
  kapalKode: string | null;
}[] = [
  { nama: "Andi Pratama", username: "peminta1", role: Role.PEMINTA, kapalKode: "KPL-A" },
  { nama: "Budi Santoso", username: "peminta2", role: Role.PEMINTA, kapalKode: "KPL-A" },
  { nama: "Joko Prasetyo", username: "gudang", role: Role.GUDANG, kapalKode: "KPL-A" },
  { nama: "Citra Lestari", username: "peminta3", role: Role.PEMINTA, kapalKode: "KPL-B" },
  { nama: "Dedi Kurniawan", username: "gudang2", role: Role.GUDANG, kapalKode: "KPL-B" },
  { nama: "Kepala Kamar Mesin A", username: "approver-a", role: Role.APPROVER, kapalKode: "KPL-A" },
  { nama: "Mualim I Kapal B", username: "approver-b", role: Role.APPROVER, kapalKode: "KPL-B" },
  { nama: "Rina Wijaya", username: "approver", role: Role.APPROVER, kapalKode: null },
  { nama: "Sari Dewi", username: "admin", role: Role.ADMIN, kapalKode: null },
];

const seedLocations = [
  { kode: "RAK-A01", nama: "Rak A-01 — Hidrolik & Pneumatik" },
  { kode: "RAK-A02", nama: "Rak A-02 — Valve & Fitting" },
  { kode: "RAK-B01", nama: "Rak B-01 — Filter & Mesin" },
  { kode: "RAK-B02", nama: "Rak B-02 — Seal, Gasket & Pelumas" },
  { kode: "RAK-C01", nama: "Rak C-01 — Listrik & Instrument" },
  { kode: "RAK-C02", nama: "Rak C-02 — Dek, Umum & Keselamatan" },
];

interface SeedItem {
  nama: string;
  spesifikasi: string;
  satuan: string;
  kategori: string;
  stokMinimum: number;
  locationKode: string;
  stokAwal: number;
}

// Kebutuhan kapal: hidrolik/pneumatik (termasuk barang dari surat pengantar
// pada gambar referensi), valve & fitting, filter & suku cadang mesin,
// seal/gasket/pelumas, listrik, dek, pengelasan, cat, dan keselamatan kerja.
// Kode barang dibuat berurutan BRG-0001, BRG-0002, ... sesuai urutan daftar.
const seedItems: SeedItem[] = [
  // Hidrolik & pneumatik
  { nama: "Flow Control 1/2 inci", spesifikasi: "Flow control valve, ulir 1/2 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 3, locationKode: "RAK-A01", stokAwal: 10 },
  { nama: "Flow Control 3/8 inci", spesifikasi: "Flow control valve, ulir 3/8 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 3, locationKode: "RAK-A01", stokAwal: 8 },
  { nama: "Flow Control 1/4 inci", spesifikasi: "Flow control valve, ulir 1/4 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 3, locationKode: "RAK-A01", stokAwal: 12 },
  { nama: "Counter Balance 1/2 inci", spesifikasi: "Counter balance valve, ulir 1/2 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 2, locationKode: "RAK-A01", stokAwal: 5 },
  { nama: "Counter Balance 3/8 inci", spesifikasi: "Counter balance valve, ulir 3/8 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 2, locationKode: "RAK-A01", stokAwal: 3 },
  { nama: "Counter Balance 1/4 inci", spesifikasi: "Counter balance valve, ulir 1/4 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 2, locationKode: "RAK-A01", stokAwal: 6 },
  { nama: "Ball Valve 1/2 inci", spesifikasi: "Ball valve, ulir 1/2 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 4, locationKode: "RAK-A01", stokAwal: 12 },
  { nama: "Ball Valve 3/8 inci", spesifikasi: "Ball valve, ulir 3/8 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 4, locationKode: "RAK-A01", stokAwal: 6 },
  { nama: "Ball Valve 1/4 inci", spesifikasi: "Ball valve, ulir 1/4 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 4, locationKode: "RAK-A01", stokAwal: 10 },
  { nama: "Ball Valve 3/4 inci", spesifikasi: "Ball valve, ulir 3/4 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 2, locationKode: "RAK-A01", stokAwal: 4 },
  { nama: "Check Valve 1/2 inci", spesifikasi: "Check valve / non-return, ulir 1/2 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 2, locationKode: "RAK-A01", stokAwal: 6 },
  { nama: "Pressure Regulator 1/4 inci", spesifikasi: "Air regulator untuk unit FRL, ulir 1/4 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 2, locationKode: "RAK-A01", stokAwal: 3 },
  { nama: "Solenoid Valve 24VDC 1/4 inci", spesifikasi: "Solenoid valve pneumatik 24VDC, ulir 1/4 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 2, locationKode: "RAK-A01", stokAwal: 4 },
  { nama: "Quick Coupling Male 1/2 inci", spesifikasi: "Quick coupling jantan untuk selang pneumatik 1/2 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 5, locationKode: "RAK-A01", stokAwal: 20 },
  { nama: "Quick Coupling Female 1/2 inci", spesifikasi: "Quick coupling betina untuk selang pneumatik 1/2 inci", satuan: "pcs", kategori: "Hidrolik & Pneumatik", stokMinimum: 5, locationKode: "RAK-A01", stokAwal: 20 },
  { nama: "Selang PU 8 mm", spesifikasi: "Tube pneumatik poliuretan diameter 8 mm", satuan: "meter", kategori: "Hidrolik & Pneumatik", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 50 },
  { nama: "Selang Hidrolik 1/4 inci", spesifikasi: "Hydraulic hose 1/4 inci, sesuaikan panjang potong", satuan: "meter", kategori: "Hidrolik & Pneumatik", stokMinimum: 5, locationKode: "RAK-A01", stokAwal: 20 },

  // Valve & fitting pipa
  { nama: "Globe Valve 1/2 inci", spesifikasi: "Globe valve ulir 1/2 inci", satuan: "pcs", kategori: "Valve & Fitting", stokMinimum: 2, locationKode: "RAK-A02", stokAwal: 5 },
  { nama: "Gate Valve 1/2 inci", spesifikasi: "Gate valve ulir 1/2 inci", satuan: "pcs", kategori: "Valve & Fitting", stokMinimum: 2, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Non-Return Valve 1/2 inci", spesifikasi: "Katup balik ulir 1/2 inci", satuan: "pcs", kategori: "Valve & Fitting", stokMinimum: 2, locationKode: "RAK-A02", stokAwal: 5 },
  { nama: "Pressure Gauge 0-10 bar", spesifikasi: "Manometer tekanan 0-10 bar", satuan: "pcs", kategori: "Valve & Fitting", stokMinimum: 2, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Elbow Fitting 1/2 inci", spesifikasi: "Sambungan siku ulir 1/2 inci", satuan: "pcs", kategori: "Valve & Fitting", stokMinimum: 10, locationKode: "RAK-A02", stokAwal: 30 },
  { nama: "Tee Fitting 1/2 inci", spesifikasi: "Sambungan tee ulir 1/2 inci", satuan: "pcs", kategori: "Valve & Fitting", stokMinimum: 10, locationKode: "RAK-A02", stokAwal: 25 },
  { nama: "Nipple 1/2 inci x 50 mm", spesifikasi: "Pipa nipple ulir luar 1/2 inci panjang 50 mm", satuan: "pcs", kategori: "Valve & Fitting", stokMinimum: 10, locationKode: "RAK-A02", stokAwal: 40 },
  { nama: "Klem Selang 1/2 inci", spesifikasi: "Hose clamp untuk selang 1/2 inci", satuan: "pcs", kategori: "Valve & Fitting", stokMinimum: 10, locationKode: "RAK-A02", stokAwal: 30 },

  // Filter & mesin
  { nama: "Filter Bahan Bakar Mesin Diesel", spesifikasi: "Filter bahan bakar, sesuaikan tipe mesin", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 2, locationKode: "RAK-B01", stokAwal: 6 },
  { nama: "Filter Oli Mesin", spesifikasi: "Filter oli, sesuaikan tipe mesin", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 2, locationKode: "RAK-B01", stokAwal: 6 },
  { nama: "Filter Udara Mesin", spesifikasi: "Air filter mesin, sesuaikan tipe mesin", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 2, locationKode: "RAK-B01", stokAwal: 4 },
  { nama: "Impeller Pompa Air Laut", spesifikasi: "Impeller pompa air laut, sesuaikan tipe pompa", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 1, locationKode: "RAK-B01", stokAwal: 2 },
  { nama: "V-Belt", spesifikasi: "Sabuk penggerak, ukuran sesuaikan puli mesin", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 2, locationKode: "RAK-B01", stokAwal: 4 },
  { nama: "Busi Mesin", spesifikasi: "Spark plug, sesuaikan tipe mesin", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 4, locationKode: "RAK-B01", stokAwal: 12 },
  { nama: "Injector Nozzle", spesifikasi: "Nozzle injector diesel, sesuaikan tipe mesin", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 1, locationKode: "RAK-B01", stokAwal: 2 },
  { nama: "Thermostat Mesin", spesifikasi: "Thermostat sistem pendingin, sesuaikan tipe mesin", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 1, locationKode: "RAK-B01", stokAwal: 2 },
  { nama: "Bearing 6204", spesifikasi: "Ball bearing seri 6204", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 2, locationKode: "RAK-B01", stokAwal: 4 },
  { nama: "Bearing 6205", spesifikasi: "Ball bearing seri 6205", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 2, locationKode: "RAK-B01", stokAwal: 4 },

  // Seal, gasket & pelumas
  { nama: "Mechanical Seal Pompa", spesifikasi: "Mechanical seal pompa, sesuaikan tipe pompa", satuan: "pcs", kategori: "Seal, Gasket & Pelumas", stokMinimum: 1, locationKode: "RAK-B02", stokAwal: 2 },
  { nama: "Seal Kit Hidrolik", spesifikasi: "Kit seal hidrolik, sesuaikan tipe silinder", satuan: "set", kategori: "Seal, Gasket & Pelumas", stokMinimum: 1, locationKode: "RAK-B02", stokAwal: 2 },
  { nama: "O-Ring Kit", spesifikasi: "Satu set o-ring berbagai ukuran", satuan: "set", kategori: "Seal, Gasket & Pelumas", stokMinimum: 1, locationKode: "RAK-B02", stokAwal: 3 },
  { nama: "Gasket Set Mesin", spesifikasi: "Satu set gasket mesin, sesuaikan tipe mesin", satuan: "set", kategori: "Seal, Gasket & Pelumas", stokMinimum: 1, locationKode: "RAK-B02", stokAwal: 2 },
  { nama: "Gemuk Lithium", spesifikasi: "Grease lithium serbaguna tube", satuan: "pcs", kategori: "Seal, Gasket & Pelumas", stokMinimum: 2, locationKode: "RAK-B02", stokAwal: 6 },
  { nama: "Oli Mesin 15W-40", spesifikasi: "Oli mesin diesel 15W-40", satuan: "liter", kategori: "Seal, Gasket & Pelumas", stokMinimum: 10, locationKode: "RAK-B02", stokAwal: 40 },

  // Listrik & instrument
  { nama: "Sekering 5A", spesifikasi: "Fuse 5 ampere", satuan: "pcs", kategori: "Listrik & Instrument", stokMinimum: 10, locationKode: "RAK-C01", stokAwal: 50 },
  { nama: "MCB 16A", spesifikasi: "Mini circuit breaker 16 ampere", satuan: "pcs", kategori: "Listrik & Instrument", stokMinimum: 2, locationKode: "RAK-C01", stokAwal: 4 },
  { nama: "Relay 24VDC", spesifikasi: "Relay kontrol 24VDC", satuan: "pcs", kategori: "Listrik & Instrument", stokMinimum: 2, locationKode: "RAK-C01", stokAwal: 6 },
  { nama: "Lampu LED 12V", spesifikasi: "Lampu LED 12 volt", satuan: "pcs", kategori: "Listrik & Instrument", stokMinimum: 4, locationKode: "RAK-C01", stokAwal: 12 },
  { nama: "Kabel Ties 200 mm", spesifikasi: "Pengikat kabel 200 mm, isi kemasan", satuan: "pack", kategori: "Listrik & Instrument", stokMinimum: 2, locationKode: "RAK-C01", stokAwal: 10 },
  { nama: "Isolasi Listrik", spesifikasi: "Electrical tape gulungan", satuan: "roll", kategori: "Listrik & Instrument", stokMinimum: 3, locationKode: "RAK-C01", stokAwal: 8 },

  // Dek, umum, pengelasan & keselamatan
  { nama: "Tali Mooring Polypropylene 24 mm", spesifikasi: "Tali tambat polypropylene diameter 24 mm", satuan: "meter", kategori: "Dek & Umum", stokMinimum: 10, locationKode: "RAK-C02", stokAwal: 50 },
  { nama: "Shackle Segel 1/2 inci", spesifikasi: "Segel/shackle ulir 1/2 inci", satuan: "pcs", kategori: "Dek & Umum", stokMinimum: 2, locationKode: "RAK-C02", stokAwal: 6 },
  { nama: "Wire Rope 10 mm", spesifikasi: "Tali kawat baja 10 mm untuk sling/rigging", satuan: "meter", kategori: "Dek & Umum", stokMinimum: 10, locationKode: "RAK-C02", stokAwal: 30 },
  { nama: "Cat Primer Epoxy 1 kg", spesifikasi: "Cat dasar epoxy kemasan 1 kg", satuan: "pcs", kategori: "Cat & Bahan Habis", stokMinimum: 2, locationKode: "RAK-C02", stokAwal: 6 },
  { nama: "Cat Topcoat Marine 1 L", spesifikasi: "Cat akhir marine kemasan 1 liter", satuan: "pcs", kategori: "Cat & Bahan Habis", stokMinimum: 2, locationKode: "RAK-C02", stokAwal: 6 },
  { nama: "Elektroda Las RB-26 2 mm", spesifikasi: "Kawat las RB-26 diameter 2 mm per kemasan", satuan: "pack", kategori: "Pengelasan & Perkakas", stokMinimum: 3, locationKode: "RAK-C02", stokAwal: 10 },
  { nama: "Mata Gerinda Potong 4 inci", spesifikasi: "Cutting disc 4 inci", satuan: "pcs", kategori: "Pengelasan & Perkakas", stokMinimum: 5, locationKode: "RAK-C02", stokAwal: 20 },
  { nama: "Helm Keselamatan", spesifikasi: "Helm kerja standar keselamatan", satuan: "pcs", kategori: "Keselamatan Kerja", stokMinimum: 2, locationKode: "RAK-C02", stokAwal: 6 },
  { nama: "Sarung Tangan Kerja", spesifikasi: "Sarung tangan kerja kain/kulit", satuan: "pcs", kategori: "Keselamatan Kerja", stokMinimum: 5, locationKode: "RAK-C02", stokAwal: 20 },
  { nama: "Kacamata Pelindung", spesifikasi: "Kacamata safety bening", satuan: "pcs", kategori: "Keselamatan Kerja", stokMinimum: 3, locationKode: "RAK-C02", stokAwal: 8 },
  { nama: "Rompi Pelampung", spesifikasi: "Life jacket / rompi pelampung", satuan: "pcs", kategori: "Keselamatan Kerja", stokMinimum: 2, locationKode: "RAK-C02", stokAwal: 4 },
];

// UUID deterministik khusus seed agar seed dapat dijalankan ulang (idempotent).
function seedMovementUuid(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function itemCode(index: number): string {
  return `BRG-${String(index + 1).padStart(4, "0")}`;
}

async function main() {
  const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);

  const kapals = new Map<string, string>();
  for (const seedKapal of seedKapals) {
    const kapal = await prisma.kapal.upsert({
      where: { kode: seedKapal.kode },
      update: { nama: seedKapal.nama, aktif: true },
      create: { ...seedKapal, aktif: true },
    });
    kapals.set(kapal.kode, kapal.id);
  }

  const users = new Map<string, string>();
  for (const seedUser of seedUsers) {
    const { kapalKode, ...userData } = seedUser;
    const kapalId = kapalKode ? (kapals.get(kapalKode) ?? null) : null;
    const user = await prisma.user.upsert({
      where: { username: seedUser.username },
      update: {
        nama: seedUser.nama,
        passwordHash,
        role: seedUser.role,
        kapalId,
        aktif: true,
      },
      create: { ...userData, passwordHash, kapalId, aktif: true },
    });
    users.set(seedUser.username, user.id);
  }

  // Lokasi rak dibuat per kapal (kode sama antar kapal sah sejak multi-kapal).
  const locations = new Map<string, string>();
  for (const kapalKode of ["KPL-A", "KPL-B"]) {
    const kapalId = kapals.get(kapalKode);
    if (!kapalId) continue;
    for (const seedLocation of seedLocations) {
      const location = await prisma.location.upsert({
        where: { kapalId_kode: { kapalId, kode: seedLocation.kode } },
        update: { nama: seedLocation.nama },
        create: { ...seedLocation, kapalId },
      });
      locations.set(`${kapalKode}:${location.kode}`, location.id);
    }
  }

  const gudangAId = users.get("gudang");
  const gudangBId = users.get("gudang2");
  const kapalAId = kapals.get("KPL-A");
  const kapalBId = kapals.get("KPL-B");
  if (!gudangAId || !gudangBId || !kapalAId || !kapalBId) {
    throw new Error("User/kapal seed tidak ditemukan setelah upsert");
  }

  async function seedItemForKapal(params: {
    kapalKode: string;
    kapalId: string;
    gudangUserId: string;
    seedItem: SeedItem;
    index: number;
    stokAwal: number;
    movementUuidIndex: number;
  }): Promise<void> {
    const kode = itemCode(params.index);
    const locationId = locations.get(
      `${params.kapalKode}:${params.seedItem.locationKode}`,
    );
    const item = await prisma.item.upsert({
      where: { kapalId_kode: { kapalId: params.kapalId, kode } },
      update: {
        nama: params.seedItem.nama,
        spesifikasi: params.seedItem.spesifikasi,
        satuan: params.seedItem.satuan,
        kategori: params.seedItem.kategori,
        stokMinimum: params.seedItem.stokMinimum,
        locationId,
        aktif: true,
      },
      create: {
        kapalId: params.kapalId,
        kode,
        nama: params.seedItem.nama,
        spesifikasi: params.seedItem.spesifikasi,
        satuan: params.seedItem.satuan,
        kategori: params.seedItem.kategori,
        stokMinimum: params.seedItem.stokMinimum,
        locationId,
        aktif: true,
      },
    });

    // Stok awal hanya lewat ledger stock_movements (tidak ada kolom stok).
    await prisma.stockMovement.upsert({
      where: { clientUuid: seedMovementUuid(params.movementUuidIndex) },
      update: {},
      create: {
        clientUuid: seedMovementUuid(params.movementUuidIndex),
        kapalId: params.kapalId,
        itemId: item.id,
        tipe: "MASUK",
        jumlah: params.stokAwal,
        refType: "STOK_AWAL",
        refId: null,
        userId: params.gudangUserId,
      },
    });
  }

  // Kapal A: seluruh 58 barang katalog.
  for (const [index, seedItem] of seedItems.entries()) {
    await seedItemForKapal({
      kapalKode: "KPL-A",
      kapalId: kapalAId,
      gudangUserId: gudangAId,
      seedItem,
      index,
      stokAwal: seedItem.stokAwal,
      // Rentang 2001+ disimpan terpisah dari seed lama (1..58, kini milik
      // kapal legacy KPL-UTAMA hasil migrasi) agar tidak bertabrakan.
      movementUuidIndex: 2001 + index,
    });
  }

  // Kapal B: 12 barang pertama dengan kode sama seperti Kapal A (sah karena
  // unik per kapal) tetapi stok awal lebih kecil — bukti isolasi stok.
  for (const [index, seedItem] of seedItems.slice(0, 12).entries()) {
    await seedItemForKapal({
      kapalKode: "KPL-B",
      kapalId: kapalBId,
      gudangUserId: gudangBId,
      seedItem,
      index,
      stokAwal: Math.max(1, seedItem.stokAwal - 2),
      movementUuidIndex: 3001 + index,
    });
  }

  const [kapalCount, userCount, locationCount, itemCount, movementCount] =
    await Promise.all([
      prisma.kapal.count(),
      prisma.user.count(),
      prisma.location.count(),
      prisma.item.count(),
      prisma.stockMovement.count(),
    ]);

  console.log(
    `Seed selesai: ${kapalCount} kapals, ${userCount} users, ${locationCount} locations, ${itemCount} items, ${movementCount} stock_movements.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
