import { PrismaClient, Role, type Prisma } from "@prisma/client";
import bcrypt from "bcrypt";
import { nextRequestNumber } from "../src/lib/requests";
import { uploadItemPhoto } from "../src/lib/storage";
import { SEED_PHOTO_CREDITS } from "../src/lib/seedPhotoCredits";

const prisma = new PrismaClient();

// Kata sandi awal semua akun seed — wajib diganti dengan akun asli di production.
const DEFAULT_PASSWORD = "swmskapal1";

// Model B: GDG-PUSAT adalah satu-satunya gudang pusat (isPusat); kapal
// operasional adalah pemesan dengan saldo stoknya sendiri.
const seedKapals: { kode: string; nama: string; isPusat: boolean }[] = [
  { kode: "GDG-PUSAT", nama: "Gudang Pusat (Darat)", isPusat: true },
  { kode: "KPL-A", nama: "Kapal A", isPusat: false },
  { kode: "KPL-B", nama: "Kapal B", isPusat: false },
];

// kapalKode: kode kapal tempat pengguna terikat; null = global (semua kapal).
// Model B: PEMINTA → kapal operasional, GUDANG → GDG-PUSAT, APPROVER/ADMIN → global.
const seedUsers: {
  nama: string;
  username: string;
  role: Role;
  kapalKode: string | null;
  departemen: string | null;
  isKoordinator: boolean;
}[] = [
  { nama: "Joko Prasetyo", username: "gudang", role: Role.GUDANG, kapalKode: "GDG-PUSAT", departemen: null, isKoordinator: false },
  { nama: "Rina Wijaya", username: "approver", role: Role.APPROVER, kapalKode: null, departemen: null, isKoordinator: false },
  { nama: "Sari Dewi", username: "admin", role: Role.ADMIN, kapalKode: null, departemen: null, isKoordinator: false },
  { nama: "Koordinator Kapal A", username: "kapal-a", role: Role.PEMINTA, kapalKode: "KPL-A", departemen: null, isKoordinator: true },
  { nama: "Andi Pratama", username: "peminta1", role: Role.PEMINTA, kapalKode: "KPL-A", departemen: "ENGINE", isKoordinator: false },
  { nama: "Koordinator Kapal B", username: "kapal-b", role: Role.PEMINTA, kapalKode: "KPL-B", departemen: null, isKoordinator: true },
  { nama: "Citra Lestari", username: "peminta3", role: Role.PEMINTA, kapalKode: "KPL-B", departemen: "DECK", isKoordinator: false },
];

// Kedaluwarsa contoh (hari dari hari seed) untuk item yang mudah basi.
const SEED_EXPIRY_DAYS: Record<string, number> = {
  "Cat Primer Epoxy 1 kg": 15,
  "Gemuk Lithium": 20,
  "O-Ring Kit": 45,
  "Elektroda Las RB-26 2 mm": 90,
};

function seedExpiryFor(nama: string): Date | null {
  const days = SEED_EXPIRY_DAYS[nama];
  return days ? new Date(Date.now() + days * 24 * 60 * 60 * 1000) : null;
}

// Departemen katalog seed (Fase 3): barang mesin/hidrolik = ENGINE,
// barang dek = DECK, sisanya UMUM (listrik, cat, pengelasan, keselamatan).
const SEED_DEPARTEMEN_BY_KATEGORI: Record<string, string> = {
  "Hidrolik & Pneumatik": "ENGINE",
  "Valve & Fitting": "ENGINE",
  "Filter & Mesin": "ENGINE",
  "Seal, Gasket & Pelumas": "ENGINE",
  "Dek & Umum": "DECK",
};

function seedDepartemenFor(item: SeedItem): string {
  return SEED_DEPARTEMEN_BY_KATEGORI[item.kategori] ?? "UMUM";
}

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

  // Fase 4: stores kecil kapal yang disebut Bos (ukuran di nama/spesifikasi).
  { nama: "Baut Set M6 x 20", spesifikasi: "Baut set segi enam M6 x 20 mm", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 60 },
  { nama: "Baut Set M8 x 25", spesifikasi: "Baut set segi enam M8 x 25 mm", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 50 },
  { nama: "Baut Set M8 x 40", spesifikasi: "Baut set segi enam M8 x 40 mm", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 50 },
  { nama: "Baut Set M10 x 30", spesifikasi: "Baut set segi enam M10 x 30 mm", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 40 },
  { nama: "Baut Set M10 x 50", spesifikasi: "Baut set segi enam M10 x 50 mm", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 40 },
  { nama: "Baut Set M12 x 50", spesifikasi: "Baut set segi enam M12 x 50 mm", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 40 },
  { nama: "Baut Set M12 x 80", spesifikasi: "Baut set segi enam M12 x 80 mm", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 30 },
  { nama: "Mur M8", spesifikasi: "Mur segi enam M8", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 60 },
  { nama: "Mur M10", spesifikasi: "Mur segi enam M10", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 60 },
  { nama: "Mur M12", spesifikasi: "Mur segi enam M12", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 50 },
  { nama: "Ring Plat M10", spesifikasi: "Ring plat datar M10", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 60 },
  { nama: "Ring Plat M12", spesifikasi: "Ring plat datar M12", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 50 },
  { nama: "Ring Per M10", spesifikasi: "Ring per/spring washer M10", satuan: "pcs", kategori: "Pengikat", stokMinimum: 10, locationKode: "RAK-A01", stokAwal: 50 },
  { nama: "Kunci Pas Set 8-19 mm", spesifikasi: "Satu set kunci pas 8-19 mm", satuan: "set", kategori: "Kunci & Perkakas", stokMinimum: 1, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Kunci Ring Set 8-19 mm", spesifikasi: "Satu set kunci ring 8-19 mm", satuan: "set", kategori: "Kunci & Perkakas", stokMinimum: 1, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Kunci Pas Ring Set", spesifikasi: "Satu set kunci pas-ring kombinasi", satuan: "set", kategori: "Kunci & Perkakas", stokMinimum: 1, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Kunci Inggris 10 inci", spesifikasi: "Kunci inggris adjustable 10 inci", satuan: "pcs", kategori: "Kunci & Perkakas", stokMinimum: 1, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Kunci L Set", spesifikasi: "Satu set kunci L hex berbagai ukuran", satuan: "set", kategori: "Kunci & Perkakas", stokMinimum: 1, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Obeng Set", spesifikasi: "Satu set obeng minus/plus berbagai ukuran", satuan: "set", kategori: "Kunci & Perkakas", stokMinimum: 1, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Tang Kombinasi 7 inci", spesifikasi: "Tang kombinasi 7 inci", satuan: "pcs", kategori: "Kunci & Perkakas", stokMinimum: 1, locationKode: "RAK-A02", stokAwal: 4 },
  { nama: "Palu Besi 1 lb", spesifikasi: "Palu besi kepala 1 lb, gagang kayu/fiber", satuan: "pcs", kategori: "Kunci & Perkakas", stokMinimum: 1, locationKode: "RAK-A02", stokAwal: 3 },
  { nama: "Piston Mesin", spesifikasi: "Piston mesin — ukuran sesuai mesin, tulis di usulan bila spesifik", satuan: "pcs", kategori: "Filter & Mesin", stokMinimum: 1, locationKode: "RAK-B01", stokAwal: 2 },
  { nama: "Ring Piston Set", spesifikasi: "Satu set ring piston — ukuran sesuai piston mesin", satuan: "set", kategori: "Filter & Mesin", stokMinimum: 1, locationKode: "RAK-B01", stokAwal: 2 },
  { nama: "Mata Bor Set", spesifikasi: "Satu set mata bor berbagai ukuran", satuan: "set", kategori: "Pemboran", stokMinimum: 1, locationKode: "RAK-C02", stokAwal: 3 },
  { nama: "Mata Bor 10 mm", spesifikasi: "Mata bor 10 mm", satuan: "pcs", kategori: "Pemboran", stokMinimum: 2, locationKode: "RAK-C02", stokAwal: 10 },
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

  console.log(
    "Catatan: seed Model B ditujukan untuk database FRESH (kosong). Data dummy per-kapal versi lama tidak dikonversi.",
  );

  const kapals = new Map<string, string>();
  for (const seedKapal of seedKapals) {
    const kapal = await prisma.kapal.upsert({
      where: { kode: seedKapal.kode },
      update: { nama: seedKapal.nama, isPusat: seedKapal.isPusat, aktif: true },
      create: { ...seedKapal, aktif: true },
    });
    kapals.set(kapal.kode, kapal.id);
  }

  const users = new Map<string, string>();
  for (const seedUser of seedUsers) {
    const { kapalKode, departemen, isKoordinator, ...userData } = seedUser;
    const kapalId = kapalKode ? (kapals.get(kapalKode) ?? null) : null;
    const user = await prisma.user.upsert({
      where: { username: seedUser.username },
      update: {
        nama: seedUser.nama,
        passwordHash,
        role: seedUser.role,
        kapalId,
        departemen,
        isKoordinator,
        aktif: true,
      },
      create: {
        ...userData,
        passwordHash,
        kapalId,
        departemen,
        isKoordinator,
        aktif: true,
      },
    });
    users.set(seedUser.username, user.id);
  }

  const pusatId = kapals.get("GDG-PUSAT");
  const kapalAId = kapals.get("KPL-A");
  const kapalBId = kapals.get("KPL-B");
  if (!pusatId || !kapalAId || !kapalBId) {
    throw new Error("Kapal seed tidak ditemukan setelah upsert");
  }

  // Lokasi rak hanya di Gudang Pusat (Model B: katalog & rak milik pusat).
  const locations = new Map<string, string>();
  for (const seedLocation of seedLocations) {
    const location = await prisma.location.upsert({
      where: { kapalId_kode: { kapalId: pusatId, kode: seedLocation.kode } },
      update: { nama: seedLocation.nama },
      create: { ...seedLocation, kapalId: pusatId },
    });
    locations.set(location.kode, location.id);
  }

  const gudangId = users.get("gudang");
  const approverId = users.get("approver");
  const pemintaAId = users.get("peminta1");
  const kapalAUserId = users.get("kapal-a");
  const kapalBUserId = users.get("kapal-b");
  const pemintaBId = users.get("peminta3");
  if (
    !gudangId ||
    !approverId ||
    !pemintaAId ||
    !kapalAUserId ||
    !kapalBUserId ||
    !pemintaBId
  ) {
    throw new Error("User seed tidak ditemukan setelah upsert");
  }

  // Model B: SATU katalog tunggal milik Gudang Pusat (58 barang). Saldo
  // kapal tidak dibuat dari seed katalog — saldo kapal hanya lahir dari
  // movement REQUEST_RECEIVE pada riwayat order di bawah.
  const itemIdByKode = new Map<string, string>();
  const itemIdByNama = new Map<string, string>();
  for (const [index, seedItem] of seedItems.entries()) {
    const kode = itemCode(index);
    const locationId = locations.get(seedItem.locationKode);
    const item = await prisma.item.upsert({
      where: { kapalId_kode: { kapalId: pusatId, kode } },
      update: {
        nama: seedItem.nama,
        spesifikasi: seedItem.spesifikasi,
        satuan: seedItem.satuan,
        kategori: seedItem.kategori,
        departemen: seedDepartemenFor(seedItem),
        tanggalKedaluwarsa: seedExpiryFor(seedItem.nama),
        stokMinimum: seedItem.stokMinimum,
        locationId,
        aktif: true,
      },
      create: {
        kapalId: pusatId,
        kode,
        nama: seedItem.nama,
        spesifikasi: seedItem.spesifikasi,
        satuan: seedItem.satuan,
        kategori: seedItem.kategori,
        departemen: seedDepartemenFor(seedItem),
        tanggalKedaluwarsa: seedExpiryFor(seedItem.nama),
        stokMinimum: seedItem.stokMinimum,
        locationId,
        aktif: true,
      },
    });
    itemIdByKode.set(kode, item.id);
    itemIdByNama.set(seedItem.nama, item.id);

    // Stok awal hanya lewat ledger stock_movements (tidak ada kolom stok).
    await prisma.stockMovement.upsert({
      where: { clientUuid: seedMovementUuid(2001 + index) },
      update: {},
      create: {
        clientUuid: seedMovementUuid(2001 + index),
        kapalId: pusatId,
        itemId: item.id,
        tipe: "MASUK",
        jumlah: seedItem.stokAwal,
        refType: "STOK_AWAL",
        refId: null,
        userId: gudangId,
      },
    });
  }

  function seedItemIdByNama(nama: string): string {
    const id = itemIdByNama.get(nama);
    if (!id) throw new Error(`Item seed tidak ditemukan: ${nama}`);
    return id;
  }

  // Foto seed terkurasi: unduh dari sumber berlisensi bebas, validasi &
  // unggah lewat helper yang sama dengan aplikasi, simpan URL bucket.
  // Kegagalan per foto hanya peringatan — seed tidak pernah gagal karenanya.
  for (const credit of SEED_PHOTO_CREDITS) {
    const itemId = itemIdByNama.get(credit.itemNama);
    if (!itemId) continue;
    const existing = await prisma.item.findUnique({
      where: { id: itemId },
      select: { fotoUrl: true },
    });
    if (existing?.fotoUrl?.includes("/item-photos/")) {
      continue;
    }
    try {
      const response = await fetch(credit.imageUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      const mime =
        response.headers.get("content-type")?.split(";")[0]?.trim() ||
        "image/jpeg";
      const uploaded = await uploadItemPhoto(
        `data:${mime};base64,${bytes.toString("base64")}`,
      );
      if (uploaded.url) {
        await prisma.item.update({
          where: { id: itemId },
          data: { fotoUrl: uploaded.url },
        });
        console.log(`Foto seed terpasang: ${credit.itemNama}`);
      } else {
        console.warn(
          `Foto seed dilewati (${credit.itemNama}): ${uploaded.warning ?? "unggah gagal"}`,
        );
      }
    } catch (error) {
      console.warn(
        `Foto seed dilewati (${credit.itemNama}): ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // --- Riwayat demo Model B (idempotent per clientUuid order) ---
  const now = new Date();
  const yyyymm = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;

  type SeedOrderItem = {
    itemId: string;
    kode: string;
    jumlahDiminta: number;
    jumlahDikirim: number;
  };

  async function seedOrder(params: {
    clientUuid: string;
    kapalId: string;
    pemintaId: string;
    keperluan: string;
    namaMesin?: string;
    status: "DIAJUKAN" | "DIKELUARKAN" | "SELESAI";
    items: SeedOrderItem[];
    pusatMovementUuidBase: number;
    shipMovementUuidBase?: number;
  }): Promise<string> {
    const existing = await prisma.goodsRequest.findUnique({
      where: { clientUuid: params.clientUuid },
      select: { id: true },
    });
    if (existing) return existing.id;

    // Nomor dihitung per kapal seperti produksi (aman di DB yang sudah
    // pernah dipakai pengujian manual — tidak nabrak REQ-…-0001 lama).
    const prefix = `REQ-${yyyymm}-`;
    const existingNumbers = await prisma.goodsRequest.findMany({
      where: { kapalId: params.kapalId, nomor: { startsWith: prefix } },
      select: { nomor: true },
    });
    const nomor = nextRequestNumber(
      existingNumbers.map((row) => row.nomor),
      now,
    );

    const isFinished = params.status === "SELESAI";
    const isShipped = params.status !== "DIAJUKAN";
    const request = await prisma.goodsRequest.create({
      data: {
        kapalId: params.kapalId,
        nomor,
        pemintaId: params.pemintaId,
        keperluan: params.keperluan,
        namaMesin: params.namaMesin ?? null,
        status: params.status,
        isEmergency: false,
        perluPengadaan: false,
        catatanGudang: isShipped ? "Stok pusat cukup (seed demo)" : null,
        gudangCheckedAt: isShipped ? now : null,
        nomorPengiriman: isShipped ? `SPG-SEED-${nomor.slice(-4)}` : null,
        catatanPengiriman: isShipped ? "Seed demo — via agen pelabuhan" : null,
        dikirimPada: isShipped ? now : null,
        diterimaPada: isFinished ? now : null,
        diterimaOlehId: isFinished ? params.pemintaId : null,
        clientUuid: params.clientUuid,
      },
      select: { id: true },
    });

    await prisma.requestItem.createMany({
      data: params.items.map((item) => ({
        requestId: request.id,
        itemId: item.itemId,
        jumlahDiminta: item.jumlahDiminta,
        jumlahDikeluarkan: item.jumlahDikirim,
      })),
    });

    const audit = async (
      action: string,
      userId: string,
      metadata: Prisma.InputJsonValue,
    ) => {
      await prisma.auditLog.create({
        data: {
          kapalId: params.kapalId,
          userId,
          action,
          entityType: "REQUEST",
          entityId: request.id,
          metadata,
        },
      });
    };
    await audit("REQUEST_CREATED", params.pemintaId, { nomor });
    if (isShipped) {
      await audit("REQUEST_GUDANG_CHECKED", gudangId!, {
        perluPengadaan: false,
        catatanGudang: "Stok pusat cukup (seed demo)",
      });
      await prisma.approval.create({
        data: {
          requestId: request.id,
          approverId: approverId!,
          keputusan: "DISETUJUI",
          catatan: "Disetujui (seed demo)",
        },
      });
      await audit("REQUEST_APPROVED", approverId!, {
        keputusan: "DISETUJUI",
        catatan: "Disetujui (seed demo)",
      });
      // KELUAR dari Gudang Pusat sebesar yang dikirim.
      for (const [i, item] of params.items.entries()) {
        if (item.jumlahDikirim <= 0) continue;
        await prisma.stockMovement.upsert({
          where: { clientUuid: seedMovementUuid(params.pusatMovementUuidBase + i) },
          update: {},
          create: {
            clientUuid: seedMovementUuid(params.pusatMovementUuidBase + i),
            kapalId: pusatId!,
            itemId: item.itemId,
            tipe: "KELUAR",
            jumlah: item.jumlahDikirim,
            refType: "REQUEST",
            refId: request.id,
            userId: gudangId!,
          },
        });
      }
      await audit("REQUEST_ISSUED", gudangId!, { nomor });
    }
    if (isFinished && params.shipMovementUuidBase) {
      // MASUK ke saldo kapal sebesar yang dikirim (terima di kapal).
      for (const [i, item] of params.items.entries()) {
        if (item.jumlahDikirim <= 0) continue;
        await prisma.stockMovement.upsert({
          where: { clientUuid: seedMovementUuid(params.shipMovementUuidBase + i) },
          update: {},
          create: {
            clientUuid: seedMovementUuid(params.shipMovementUuidBase + i),
            kapalId: params.kapalId,
            itemId: item.itemId,
            tipe: "MASUK",
            jumlah: item.jumlahDikirim,
            refType: "REQUEST_RECEIVE",
            refId: request.id,
            userId: params.pemintaId,
          },
        });
      }
      await audit("REQUEST_RECEIPT_CONFIRMED", params.pemintaId, {
        nomor,
      });
    }
    return request.id;
  }

  const flowControlHalf = seedItemIdByNama("Flow Control 1/2 inci");
  const flowControlQuarter = seedItemIdByNama("Flow Control 1/4 inci");
  const ballValveHalf = seedItemIdByNama("Ball Valve 1/2 inci");
  const ballValve38 = seedItemIdByNama("Ball Valve 3/8 inci");
  const pressureGauge = seedItemIdByNama("Pressure Gauge 0-10 bar");
  const fuelFilter = seedItemIdByNama("Filter Bahan Bakar Mesin Diesel");

  const orderA1Id = await seedOrder({
    clientUuid: seedMovementUuid(5001),
    kapalId: kapalAId,
    pemintaId: kapalAUserId,
    keperluan: "Perawatan rutin mesin (seed demo)",
    namaMesin: "Main Engine No. 1",
    status: "SELESAI",
    items: [
      { itemId: flowControlHalf, kode: "BRG-0001", jumlahDiminta: 5, jumlahDikirim: 5 },
      { itemId: ballValveHalf, kode: "BRG-0007", jumlahDiminta: 3, jumlahDikirim: 3 },
    ],
    pusatMovementUuidBase: 4101,
    shipMovementUuidBase: 4201,
  });

  // Satu catatan pemakaian di Kapal A atas order yang sudah diterima.
  await prisma.stockMovement.upsert({
    where: { clientUuid: seedMovementUuid(4301) },
    update: {},
    create: {
      clientUuid: seedMovementUuid(4301),
      kapalId: kapalAId,
      itemId: flowControlHalf,
      tipe: "KELUAR",
      jumlah: 1,
      refType: "PEMAKAIAN_KAPAL",
      refId: orderA1Id,
      catatan:
        "[Main Engine No. 1] Perawatan rutin (seed) · Dipakai oleh Masinis Jaga",
      userId: pemintaAId,
    },
  });

  await seedOrder({
    clientUuid: seedMovementUuid(5002),
    kapalId: kapalAId,
    pemintaId: kapalAUserId,
    keperluan: "Suku cadang jaga (seed demo)",
    namaMesin: "Aux Gen 2",
    status: "DIKELUARKAN",
    items: [
      { itemId: ballValveHalf, kode: "BRG-0007", jumlahDiminta: 3, jumlahDikirim: 3 },
      { itemId: pressureGauge, kode: "BRG-0021", jumlahDiminta: 2, jumlahDikirim: 2 },
    ],
    pusatMovementUuidBase: 4401,
  });

  await seedOrder({
    clientUuid: seedMovementUuid(5003),
    kapalId: kapalBId,
    pemintaId: kapalBUserId,
    keperluan: "Perawatan rutin (seed demo)",
    namaMesin: "Pompa Air Laut",
    status: "SELESAI",
    items: [
      { itemId: flowControlQuarter, kode: "BRG-0003", jumlahDiminta: 4, jumlahDikirim: 4 },
      { itemId: fuelFilter, kode: "BRG-0026", jumlahDiminta: 3, jumlahDikirim: 3 },
    ],
    pusatMovementUuidBase: 4501,
    shipMovementUuidBase: 4601,
  });

  await seedOrder({
    clientUuid: seedMovementUuid(5004),
    kapalId: kapalBId,
    pemintaId: kapalBUserId,
    keperluan: "Cadangan perbaikan (seed demo)",
    status: "DIAJUKAN",
    items: [
      { itemId: ballValve38, kode: "BRG-0008", jumlahDiminta: 2, jumlahDikirim: 0 },
    ],
    pusatMovementUuidBase: 4701,
  });

  const [
    kapalCount,
    userCount,
    locationCount,
    itemCount,
    movementCount,
    requestCount,
  ] = await Promise.all([
    prisma.kapal.count(),
    prisma.user.count(),
    prisma.location.count(),
    prisma.item.count(),
    prisma.stockMovement.count(),
    prisma.goodsRequest.count(),
  ]);

  console.log(
    `Seed selesai: ${kapalCount} kapals, ${userCount} users, ${locationCount} locations, ${itemCount} items, ${movementCount} stock_movements, ${requestCount} requests.`,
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
