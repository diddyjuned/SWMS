# SWMS Kapal — Stock Opname & Inventory Reconciliation

Fitur stok opname (Tahap 7.3) memungkinkan petugas gudang menghitung fisik barang, membandingkannya dengan stok sistem dari ledger, mengajukan selisih untuk ditinjau approver, lalu memposting penyesuaian ke `stock_movements` — tanpa pernah menimpa angka stok secara langsung. Sejak multi-kapal (`docs/multi-kapal.md`), setiap sesi terikat satu kapal (diturunkan dari lokasi terpilih, kapal pengguna terikat, atau pilihan kapal pengguna global) dan nomor sesi unik per kapal.

## Alur status sesi

```mermaid
stateDiagram-v2
  [*] --> DRAFT: GUDANG buat sesi (snapshot)
  DRAFT --> COUNTING: simpan hasil hitung pertama
  COUNTING --> COUNTING: simpan draft lagi / hitung ulang item konflik
  COUNTING --> SUBMITTED: ajukan (semua item terhitung & ledger tak berubah)
  SUBMITTED --> APPROVED: approver setujui
  SUBMITTED --> REJECTED: approver tolak
  APPROVED --> POSTED: GUDANG posting penyesuaian
  APPROVED --> COUNTING: posting gagal — ledger berubah (perlu hitung ulang)
  DRAFT --> CANCELLED: batalkan
  COUNTING --> CANCELLED: batalkan
```

## Model data

Migrasi aditif `stock_opname` (tidak mengubah data lama):

- **`stocktake_sessions`**: `id`, `nomor` unik (`OT-YYYYMM-XXXX`, dibuat server), `status`, `location_id` (nullable = seluruh lokasi), `created_by`, `client_uuid` unik (UUID operasi pembuatnya), `submitted_at`, `approved_by`/`approved_at`, `notes`, `review_notes`, timestamps.
- **`stocktake_items`**: satu baris per barang per sesi (unik `session_id + item_id`), berisi `system_qty_snapshot`, `snapshot_ledger_count`, `counted_qty` (nullable sampai dihitung), `difference` (disimpan saat hitung: fisik − sistem), `snapshot_at`, `needs_recount`, `count_notes`, `counted_by`, `counted_at`.

Selisih selalu dihitung: **selisih = jumlah fisik − stok sistem**, dan rumus ledger tidak berubah: `stok = SUM(MASUK) − SUM(KELUAR) + SUM(PENYESUAIAN)`.

## Snapshot & deteksi konflik (integritas)

1. Saat sesi dibuat, server mengambil snapshot per item: kuantitas sistem (agregasi ledger) **dan `snapshotLedgerCount`** = jumlah baris `stock_movements` barang tersebut (ledger bersifat append-only, jadi hitung ini monoton sebagai versi).
2. Sebelum **submit** dan sebelum **posting**, server menghitung ulang jumlah movement dan membandingkannya dengan snapshot. Perubahan apa pun (masuk/keluar/penyesuaian lain, walau neto nol) menandai item terkait `needsRecount = true`:
   - Saat submit: sesi tetap `COUNTING`, item ditandai lewat transaksi pencatat konflik (audit `STOCKTAKE_RECOUNT_NEEDED`), operasi sync berstatus CONFLICT dengan pesan berisi kode barang.
   - Saat posting (setelah sempat disetujui): item ditandai, sesi kembali ke `COUNTING` dengan approval dibersihkan (`approvedBy`/`approvedAt`/`submittedAt` dikosongkan), audit `STOCKTAKE_CONFLICT_RECOUNT` — sesi harus diajukan & disetujui ulang.
3. Menyimpan hitung untuk item `needsRecount` memperbarui snapshotnya ke stok/ledger-count terkini, menghitung ulang selisih dari snapshot baru, dan membersihkan flag. Cara ini mencegah adjustment berbasis snapshot basi.
4. Posting mengunci baris sesi dan baris item (`SELECT … FOR UPDATE`, konsisten dengan pengeluaran barang), membuat movement `PENYESUAIAN` bertanda per item berselisih (ref `STOCKTAKE`), memeriksa hasil akhir tidak negatif, dan menulis audit — semua dalam satu transaksi. Status `POSTED` bersifat terminal: posting ulang (operasi baru) ditolak, replay operasi yang sama dikembalikan sebagai SUCCESS dari registry tanpa movement ganda. Notifikasi reorder-point ikut dibuat dalam transaksi yang sama bila adjustment membuat stok jatuh melewati minimum.

## Otorisasi

| Aksi | GUDANG (pemilik sesi) | APPROVER | ADMIN | PEMOHON |
|---|---|---|---|---|
| Buat sesi, isi hitung, simpan draft, ajukan, posting, batalkan (draft/counting) | ✔ | — | batalkan saja | — |
| Lihat sesi | miliknya | yang sudah SUBMITTED ke atas | semua | — |
| Setujui / tolak (+ catatan wajib) | — | ✔ | — | — |

Semua pengecekan dilakukan di server: proxy (prefix `/stok-opname`), guard halaman per role + kepemilikan, filter query per role pada daftar, dan role-map per operasi pada `/api/sync`. Hasil yang sudah `POSTED` tidak dapat diubah; sesi `DRAFT`/`COUNTING` milik gudang lain tidak dapat diedit (hanya pemilik yang dapat menyimpan hitungan).

## Sinkronisasi offline (Tahap 8)

Tidak ada mekanisme kedua — opname memakai outbox & `/api/sync` yang sama:

| Operation type | Peran | Isi payload |
|---|---|---|
| `STOCKTAKE_CREATE` | GUDANG | `location_id` (boleh null), `notes` |
| `STOCKTAKE_SAVE_COUNTS` | GUDANG pemilik | referensi sesi + `entries[]` (`item_id`, `counted_qty ≥ 0`, catatan) |
| `STOCKTAKE_SUBMIT` | GUDANG pemilik | referensi sesi |
| `STOCKTAKE_APPROVE` | APPROVER | referensi sesi, `keputusan`, `catatan` |
| `STOCKTAKE_POST` | GUDANG | referensi sesi |
| `STOCKTAKE_CANCEL` | GUDANG pemilik / ADMIN | referensi sesi |

Referensi sesi dapat berupa `session_id` (sesi yang sudah ada di server) atau `session_client_uuid` (UUID operasi `STOCKTAKE_CREATE` yang belum tentu sudah tersinkron — di-resolve dari registry/hasil batch sebelumnya). Draft hitungan yang dibuat offline hanyalah operasi outbox: **belum ada `stock_movements` resmi** sampai server menerima dan sesi melewati approval + posting. Bila snapshot sudah tidak valid saat sinkronisasi, operasi berakhir CONFLICT dengan pesan item yang perlu dihitung ulang, antrean tidak di-retry otomatis, dan petugas memperbaiki hitungan di halaman detail.

## UI

- **Daftar sesi** `/stok-opname` — terfilter per role, badge status, progres terhitung, badge jumlah perlu hitung ulang.
- **Buat sesi** `/stok-opname/tambah` — pilih lokasi rak/bin atau seluruh lokasi + catatan.
- **Detail & hitung** `/stok-opname/[id]` — ringkasan selisih (badge Sesuai / Kurang / Lebih / Perlu dihitung ulang / Belum dihitung), formulir hitung per item dengan stok sistem, tombol Simpan Draft & Ajukan, tombol Posting (saat APPROVED), Batalkan (saat DRAFT/COUNTING), keputusan approver (setuju/tolak + catatan wajib), riwayat penyesuaian ledger, dan AuditTimeline.
- Menu **Stok Opname** tersedia untuk GUDANG, APPROVER, dan ADMIN.

## Pengujian

- Unit: selisih (kurang/lebih/sesuai), generator nomor sesi.
- Integrasi API (melalui `/api/sync` dengan sesi tiap role): buat sesi + snapshot, simpan hitungan (selisih −1 terdeteksi), movement lain setelah snapshot → submit CONFLICT + `needsRecount`, hitung ulang menyegarkan snapshot, ajukan → setujui (role salah ditolak) → posting (`PENYESUAIAN −2`, stok = fisik), replay posting tidak menggandakan, posting ulang ditolak, `counted_qty` negatif ditolak payload, dan alur REJECTED tidak dapat diposting.
- Browser: buat sesi dan simpan draft hitungan lewat UI tersinkronisasi (Tahap 8).
