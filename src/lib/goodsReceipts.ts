import { createHash } from "node:crypto";

/** Nomor dokumen barang masuk berikutnya untuk satu tahun: BM-2026-0001, ... */
export function nextGoodsReceiptNumber(
  existingNumbers: string[],
  year: number,
): string {
  let max = 0;
  for (const number of existingNumbers) {
    const match = /^BM-(\d{4})-(\d+)$/.exec(number);
    if (match && Number(match[1]) === year) {
      const value = Number.parseInt(match[2], 10);
      if (Number.isSafeInteger(value) && value > max) {
        max = value;
      }
    }
  }
  return `BM-${year}-${String(max + 1).padStart(4, "0")}`;
}

/**
 * client_uuid movement yang deterministik dari client_uuid receipt + item,
 * berbentuk UUID. Pengiriman ulang receipt yang sama menghasilkan UUID yang
 * sama, sehingga unik di database sekaligus idempotent.
 */
export function movementClientUuid(
  receiptClientUuid: string,
  itemId: string,
): string {
  const hex = createHash("sha256")
    .update(`${receiptClientUuid}:${itemId}`)
    .digest("hex")
    .slice(0, 32);
  const variant = (8 + (Number.parseInt(hex[16], 16) % 4)).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
