import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcrypt";

const prisma = new PrismaClient();

// Password semua akun demo (hanya untuk data demo — wajib diganti di production).
const DEMO_PASSWORD = "demo1234";

const demoUsers: { nama: string; username: string; role: Role }[] = [
  { nama: "Demo Peminta Satu", username: "peminta1", role: Role.PEMINTA },
  { nama: "Demo Peminta Dua", username: "peminta2", role: Role.PEMINTA },
  { nama: "Demo Petugas Gudang", username: "gudang", role: Role.GUDANG },
  { nama: "Demo Approver", username: "approver", role: Role.APPROVER },
  { nama: "Demo Admin", username: "admin", role: Role.ADMIN },
];

const demoLocations = [
  { kode: "RAK-A01", nama: "Rak A-01" },
  { kode: "RAK-A02", nama: "Rak A-02" },
  { kode: "RAK-B01", nama: "Rak B-01" },
];

interface DemoItem {
  kode: string;
  nama: string;
  spesifikasi: string;
  kategori: string;
  stokMinimum: number;
  locationKode: string;
  stokAwal: number;
}

// Enam item contoh berlabel DEMO (satuan pcs). Item keenam melengkapi pasangan
// Ball Valve 3/8 inci dari daftar lima item pada instruksi tahap ini.
const demoItems: DemoItem[] = [
  {
    kode: "DEMO-FC-12",
    nama: "DEMO - Flow Control 1/2 inci",
    spesifikasi: "Flow control valve, ulir 1/2 inci",
    kategori: "Flow Control",
    stokMinimum: 3,
    locationKode: "RAK-A01",
    stokAwal: 10,
  },
  {
    kode: "DEMO-FC-38",
    nama: "DEMO - Flow Control 3/8 inci",
    spesifikasi: "Flow control valve, ulir 3/8 inci",
    kategori: "Flow Control",
    stokMinimum: 3,
    locationKode: "RAK-A01",
    stokAwal: 8,
  },
  {
    kode: "DEMO-BV-12",
    nama: "DEMO - Ball Valve 1/2 inci",
    spesifikasi: "Ball valve, ulir 1/2 inci",
    kategori: "Ball Valve",
    stokMinimum: 4,
    locationKode: "RAK-A02",
    stokAwal: 12,
  },
  {
    kode: "DEMO-BV-38",
    nama: "DEMO - Ball Valve 3/8 inci",
    spesifikasi: "Ball valve, ulir 3/8 inci",
    kategori: "Ball Valve",
    stokMinimum: 4,
    locationKode: "RAK-A02",
    stokAwal: 6,
  },
  {
    kode: "DEMO-CB-12",
    nama: "DEMO - Counter Balance 1/2 inci",
    spesifikasi: "Counter balance valve, ulir 1/2 inci",
    kategori: "Counter Balance",
    stokMinimum: 2,
    locationKode: "RAK-B01",
    stokAwal: 5,
  },
  {
    kode: "DEMO-CB-38",
    nama: "DEMO - Counter Balance 3/8 inci",
    spesifikasi: "Counter balance valve, ulir 3/8 inci",
    kategori: "Counter Balance",
    stokMinimum: 5,
    locationKode: "RAK-B01",
    stokAwal: 3,
  },
];

// UUID deterministik khusus seed agar seed dapat dijalankan ulang (idempotent).
function seedMovementUuid(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const users = new Map<string, string>();
  for (const demoUser of demoUsers) {
    const user = await prisma.user.upsert({
      where: { username: demoUser.username },
      update: {
        nama: demoUser.nama,
        passwordHash,
        role: demoUser.role,
        aktif: true,
      },
      create: { ...demoUser, passwordHash, aktif: true },
    });
    users.set(demoUser.username, user.id);
  }

  const locations = new Map<string, string>();
  for (const demoLocation of demoLocations) {
    const location = await prisma.location.upsert({
      where: { kode: demoLocation.kode },
      update: { nama: demoLocation.nama },
      create: demoLocation,
    });
    locations.set(location.kode, location.id);
  }

  const gudangUserId = users.get("gudang");
  if (!gudangUserId) {
    throw new Error("User gudang demo tidak ditemukan setelah upsert");
  }

  for (const [index, demoItem] of demoItems.entries()) {
    const item = await prisma.item.upsert({
      where: { kode: demoItem.kode },
      update: {
        nama: demoItem.nama,
        spesifikasi: demoItem.spesifikasi,
        satuan: "pcs",
        kategori: demoItem.kategori,
        stokMinimum: demoItem.stokMinimum,
        locationId: locations.get(demoItem.locationKode),
        aktif: true,
      },
      create: {
        kode: demoItem.kode,
        nama: demoItem.nama,
        spesifikasi: demoItem.spesifikasi,
        satuan: "pcs",
        kategori: demoItem.kategori,
        stokMinimum: demoItem.stokMinimum,
        locationId: locations.get(demoItem.locationKode),
        aktif: true,
      },
    });

    // Stok awal hanya lewat ledger stock_movements (tidak ada kolom stok).
    await prisma.stockMovement.upsert({
      where: { clientUuid: seedMovementUuid(index + 1) },
      update: {},
      create: {
        clientUuid: seedMovementUuid(index + 1),
        itemId: item.id,
        tipe: "MASUK",
        jumlah: demoItem.stokAwal,
        refType: "STOK_AWAL",
        refId: null,
        userId: gudangUserId,
      },
    });
  }

  const [userCount, locationCount, itemCount, movementCount] =
    await Promise.all([
      prisma.user.count(),
      prisma.location.count(),
      prisma.item.count(),
      prisma.stockMovement.count(),
    ]);

  console.log(
    `Seed selesai: ${userCount} users, ${locationCount} locations, ${itemCount} items, ${movementCount} stock_movements.`,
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
