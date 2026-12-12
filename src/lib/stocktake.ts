/** Selisih stok opname: jumlah fisik - stok sistem. */
export function stocktakeDifference(
  countedQty: number,
  systemQty: number,
): number {
  return countedQty - systemQty;
}

/** Nomor sesi berikutnya: OT-YYYYMM-0001, OT-YYYYMM-0002, ... */
export function nextStocktakeNumber(
  existingNumbers: string[],
  date: Date,
): string {
  const prefix = `OT-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}-`;
  let max = 0;
  for (const number of existingNumbers) {
    if (!number.startsWith(prefix)) continue;
    const value = Number.parseInt(number.slice(prefix.length), 10);
    if (Number.isSafeInteger(value) && value > max) {
      max = value;
    }
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}
