export interface DuplicateCandidate {
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
  kodeImpa: string | null;
  partNumber: string | null;
}

/** Pilihan satuan baku master barang (Fase 4); nilai lain tetap diterima via "lain". */
export const ITEM_SATUAN_OPTIONS = [
  "pcs",
  "set",
  "pack",
  "kg",
  "liter",
  "meter",
  "roll",
  "kaleng",
  "box",
] as const;

/** Normalisasi teks untuk perbandingan duplikat: kecilkan huruf, seragamkan ×/x, buang tanda baca, rapatkan spasi. */
export function normalizeItemText(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Satuan kanonik untuk perbandingan (sinonim umum dipetakan). */
export function canonicalSatuan(value: string | null | undefined): string {
  const normalized = normalizeItemText(value);
  const map: Record<string, string> = {
    buah: "pcs",
    pc: "pcs",
    piece: "pcs",
    pieces: "pcs",
    pak: "pack",
    paket: "pack",
    bungkus: "pack",
    lusin: "pack",
    ltr: "liter",
    lt: "liter",
    mtr: "meter",
    m: "meter",
  };
  return map[normalized] ?? normalized;
}

/** Token ukuran (angka + satuan ukuran) dari teks, untuk deteksi kemiripan. */
export function sizeTokens(value: string | null | undefined): string[] {
  const normalized = ` ${normalizeItemText(value)} `;
  const tokens = new Set<string>();
  for (const match of normalized.matchAll(/(\d+(?:[.,]\d+)?)\s*(mm|cm|inch|inci|in|m|kg|lb|awg|a|v|w|bar|psi|x)?/g)) {
    const num = match[1].replace(",", ".");
    tokens.add(match[2] ? `${num}${match[2]}` : num);
  }
  return [...tokens];
}

export interface DuplicateLookupItem extends DuplicateCandidate {
  id: string;
  aktif: boolean;
}

/**
 * Temukan kandidat duplikat pada katalog satu kapal (pusat):
 * - persis: nama + spesifikasi + satuan ternormalisasi sama persis;
 * - mirip: nama ternormalisasi sama dan token ukuran tumpang-tindih,
 *   atau kode IMPA/part number sama.
 */
export function findDuplicateCandidates(
  existing: DuplicateLookupItem[],
  candidate: DuplicateCandidate,
  excludeId?: string,
): { exact: DuplicateLookupItem[]; similar: DuplicateLookupItem[] } {
  const candNama = normalizeItemText(candidate.nama);
  const candSpec = normalizeItemText(candidate.spesifikasi);
  const candSatuan = canonicalSatuan(candidate.satuan);
  const candSizes = new Set([
    ...sizeTokens(candidate.nama),
    ...sizeTokens(candidate.spesifikasi),
  ]);
  const impa = (candidate.kodeImpa ?? "").trim();
  const part = normalizeItemText(candidate.partNumber);
  const exact: DuplicateLookupItem[] = [];
  const similar: DuplicateLookupItem[] = [];
  for (const item of existing) {
    if (excludeId && item.id === excludeId) continue;
    const sameNama = normalizeItemText(item.nama) === candNama;
    const exactMatch =
      sameNama &&
      normalizeItemText(item.spesifikasi) === candSpec &&
      canonicalSatuan(item.satuan) === candSatuan;
    if (exactMatch) {
      exact.push(item);
      continue;
    }
    const sizesOverlap =
      sameNama &&
      sizeTokens(item.spesifikasi).some((token) => candSizes.has(token));
    const sameImpa = impa.length > 0 && (item.kodeImpa ?? "").trim() === impa;
    const samePart = part.length > 0 && normalizeItemText(item.partNumber) === part;
    if (sizesOverlap || sameImpa || samePart) {
      similar.push(item);
    }
  }
  return { exact, similar };
}

/**
 * Kode baku barang berikutnya: BRG-0001, BRG-0002, ... dari kode terbesar
 * yang sudah ada. Kode dengan pola lain (mis. DEMO-FC-12) diabaikan.
 */
export function nextItemCode(existingCodes: string[]): string {
  let max = 0;
  for (const code of existingCodes) {
    const match = /^BRG-(\d+)$/.exec(code);
    if (match) {
      const value = Number.parseInt(match[1], 10);
      if (Number.isSafeInteger(value) && value > max) {
        max = value;
      }
    }
  }
  return `BRG-${String(max + 1).padStart(4, "0")}`;
}
