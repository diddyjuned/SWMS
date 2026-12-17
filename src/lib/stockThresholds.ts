/**
 * Ambang notifikasi stok tetap (arahan atasan, 2026-12-14) — berlaku di
 * samping `stokMinimum` per barang, bukan menggantikannya:
 * - Gudang Pusat: sisa <= 1 pc/unit dianggap kritis (segera pengadaan).
 * - Kapal: stok mencapai >= 4 dianggap mulai menumpuk (jangan order lagi
 *   dulu supaya stok di gudang kapal tidak banyak menumpuk).
 *
 * Sengaja fix di kode untuk iterasi ini (tanpa kolom per barang): barang
 * satuan besar (baut, selang, dsb.) bisa diatur per item pada iterasi
 * berikutnya bila ambang fix ini terbukti menimbulkan noise.
 * File ini pure (tanpa impor db) agar aman dipakai komponen client.
 */
export const PUSAT_STOK_KRITIS = 1;
export const KAPAL_STOK_BATAS = 4;
