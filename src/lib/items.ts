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
