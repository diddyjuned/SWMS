# SWMS Kapal — Alur Operasional Hybrid (Onboard vs Darat)

> **Status: ARSIP HISTORIS — superseded penuh oleh Model B** (`docs/model-b.md`, 2026-12-13) dan Fase 4 (`docs/implementation-plan-penyesuaian-bos.md`). Dokumen di bawah dipertahankan sebagai catatan era hybrid; jangan dipakai sebagai acuan implementasi/demo.
> Jalur *direct issue* untuk order sudah dihapus — order selalu lewat
> cek Gudang Pusat → approve kantor → kirim → terima di kapal. Konsumsi
> onboard lewat `VESSEL_CONSUME` (Fase 2 Model B) **sudah dibangun**
> (2026-12-13) dengan form Catat Pemakaian di halaman Stok Kapal Saya.
> Dokumen ini dipertahankan sebagai catatan keputusan hybrid sebelumnya.

Keputusan produk (target: **pilot operasional kapal eksplorasi nyata**,
bukan ERP maritim penuh): bedakan **konsumsi stok yang sudah ada di kapal**
dari **pengadaan barang baru**. Prinsipnya sederhana dan jalan lebih
penting daripada lengkap — tidak ada sistem PO/RFQ/PMS di aplikasi ini;
pengadaan darat tetap boleh lewat ERP/email kantor mana pun.

## 1. Dua jalur permintaan

```mermaid
flowchart TD
  A["PEMOHON buat permintaan<br/>(DIAJUKAN, opsional: nama mesin/aset)"] --> B{"Stok cukup penuh & rutin?"}
  B -->|"Ya (1-klik, jalan offline)"| C["GUDANG keluarkan LANGSUNG<br/>(tanpa approval)"]
  B -->|"Tidak / perlu keputusan"| B2["GUDANG simpan pengecekan<br/>(isi gudangCheckedAt + catatan)"]
  B2 -->|"stok sebagian / rutin"| D["APPROVER onboard (terikat kapal)<br/>atau global sebagai fallback"]
  B2 -->|"Perlu Pengadaan"| E["APPROVER GLOBAL darat<br/>(wajib global + notif otomatis)"]
  D --> F["GUDANG keluarkan<br/>(boleh sebagian)"]
  E -->|disetujui| F
  E -->|barang masuk dulu| F
  C --> G["PEMOHON konfirmasi terima (SELESAI)"]
  F --> G
  H["Barang Keluar Darurat (GUDANG)"] --> I["Stok langsung terpotong"]
  I --> J["Ditinjau APPROVER/ADMIN (sesudahnya)"]
```

| Jalur | Syarat server (ditegakkan di `POST /api/sync`) | Siapa yang memutuskan |
|---|---|---|
| **Langsung (rutin)** | Status `DIAJUKAN`; `perluPengadaan=false`; jumlah dikeluarkan = **jumlah penuh** diminta; stok ≥ diminta (dihitung ulang setelah lock). Bisa 1-klik & jalan offline tanpa menunggu `REQUEST_GUDANG_CHECK` terpisah | GUDANG sendiri. `gudangCheckedAt` otomatis terisi; audit khusus `REQUEST_ISSUED_DIRECT`; timeline berlabel "dikeluarkan langsung (stok rutin)" |
| **Approval biasa** | Status `DIAJUKAN` dan **sudah dicek gudang** (`gudangCheckedAt != null`, mencegah bypass aturan Perlu Pengadaan) | APPROVER onboard terikat kapal (mendapat notif saat stok kurang), atau APPROVER global sebagai fallback (kapal tanpa akun approver onboard tidak deadlock) |
| **Perlu Pengadaan** | Status `DIAJUKAN`, sudah dicek gudang, dan `perluPengadaan=true` | **Hanya APPROVER global** (kapalId NULL, mendapat notif otomatis saat gudang menandai Perlu Pengadaan). Approver onboard yang mencoba ditolak CONFLICT. Setelah disetujui, GUDANG mengeluarkan bila stok sudah ada (sebagian tetap boleh) |
| **Darurat** | Form Barang Keluar Darurat | GUDANG langsung potong stok; ditinjau sesudahnya oleh APPROVER/ADMIN (onboard kapalnya atau global) |
| **Stok opname** | Sesi opname kapal tersebut | APPROVER onboard terikat atau global (tidak berubah dari sebelumnya) |

Catatan sadar:

- Pemisahan tugas jalur langsung adalah *pemohon membuat → gudang mengeluarkan langsung → pemohon mengonfirmasi*. Approver sengaja dilewati hanya untuk konsumsi rutin stok-penuh agar tetap lancar saat kapal offline; semua tetap teraudit (`audit_logs` dalam transaksi yang sama) dan pemohon tetap harus mengonfirmasi penerimaan sebelum SELESAI.
- Pengeluaran sebagian **tidak bisa** lewat jalur langsung — harus lewat pengecekan gudang + approval dulu.
- Permintaan yang **belum dicek gudang** (`gudangCheckedAt = null`) tidak muncul di `/persetujuan` dan ditolak di server bila approver mencoba memutuskannya — mencegah approver onboard menyetujui permintaan yang sebenarnya harus ditandai `Perlu Pengadaan` ke darat.
- Default inbox `/persetujuan` untuk **APPROVER global (darat)** hanya menampilkan permintaan `Perlu Pengadaan` atau dari kapal tanpa approver onboard (dengan tombol toggle **Semua Kapal** bila ingin melihat seluruh antrean).
- Dashboard "Menunggu Approval" menghitung permintaan `DIAJUKAN` yang sudah dicek gudang (`gudangCheckedAt != null`) sesuai cakupan role.

## 2. Field standar maritim (versi ringan, tanpa PMS)

Migrasi aditif `20261212143000_kode_maritim`, semua opsional:

| Field | Letak | Makna |
|---|---|---|
| `items.kode_impa` | Master barang | Kode IMPA 6 digit angka untuk *stores* generik. Kosong = bukan barang katalog IMPA. Muncul di daftar/detail barang, pencarian (daftar barang & Pelacakan), dan CSV ekspor mutasi (kolom "Kode IMPA") |
| `items.part_number` | Master barang | Maker part number untuk spare teknis mesin (teks bebas, maks 60 char). Tampilan & pencarian sama seperti IMPA |
| `requests.nama_mesin` | Permintaan & darurat | Mesin/aset tujuan pemakaian, teks bebas (mis. `Main Engine No. 1`). Tampil di detail permintaan/gudang/persetujuan, daftar Pelacakan, dan snapshot offline |

Bukan cakupan tahap ini (sengaja diparkir, lihat roadmap di bawah): pohon
equipment PMS, nomor gambar/serial number mesin, siklus PO/RFQ/on-order,
pencatatan selisih gangway terstruktur, batch/expiry FEFO, peminjaman
tools, dan pembatasan role per departemen Engine/Deck.

## 3. Akun approver onboard (seed demo)

| Username | Role | Kapal |
|---|---|---|
| `approver-a` | APPROVER | KPL-A (onboard/KKM) |
| `approver-b` | APPROVER | KPL-B (onboard/Mualim I) |
| `approver` | APPROVER | Global (darat) |

Di kapal nyata, akun onboard dibuat admin lewat Admin → Pengguna dengan
kapal terpilih. Bila suatu kapal tidak punya akun approver onboard, jalur
approval biasa tetap bisa diputuskan approver global.

## 4. Cara menguji manual

1. `pemohon1` buat permintaan barang yang stoknya cukup penuh (isi
   "Mesin / aset tujuan" opsional), ajukan.
2. `gudang`: detail permintaan → bagian **Keluarkan Langsung (Stok Rutin)**
   langsung tersedia (1-klik, bisa saat offline tanpa simpan pengecekan
   terpisah) → klik Keluarkan Langsung Semua Barang. Timeline pemohon
   menampilkan "Barang dikeluarkan langsung (stok rutin)".
3. `pemohon1` konfirmasi terima → SELESAI.
4. Kasus approval: minta barang melebihi stok → login `approver-a` /
   `approver` dulu → permintaan **belum muncul** di `/persetujuan`.
   Lalu `gudang` simpan pengecekan (tanpa Perlu Pengadaan) → `approver-a`
   mendapat notifikasi & menyetujui → `gudang` keluarkan sebagian yang
   tersedia. Ulangi dengan menandai **Perlu Pengadaan** → `approver`
   global mendapat notifikasi & permintaan muncul di **Prioritas Darat**;
   `approver-a` tidak bisa memutuskannya.
5. Master barang: tambah barang dengan Kode IMPA `123456` dan part number
   → cari di Daftar Barang / Pelacakan dengan potongan kode itu → muncul.
   IMPA 5 digit ditolak server.

Pengujian otomatis: unit `src/lib/validators.test.ts` (format IMPA,
part number, nama mesin), integration test hybrid di
`src/lib/sync/sync.integration.test.ts` (langsung ditolak sebelum cek &
untuk parsial; penuh berhasil + audit direct; Perlu Pengadaan hanya
global; ITEM_CREATE menyimpan/menolak kode maritim).

## 5. Roadmap bertahap (belum dibangun)

1. **Pengadaan darat terhubung**: status sederhana
   `Perlu Pengadaan → Sedang Dipesan → Diterima` + kolom kondisi/selisih
   pada barang masuk — hanya bila kantor belum punya sistem purchasing.
2. **Expiry**: kolom tanggal kadaluarsa opsional + alert dashboard;
   baru kemudian batch/FEFO bila bahan kimia & cat banyak.
3. **Tools**: tabel peminjaman terpisah di luar ledger stok.
4. **Departemen Engine/Deck**: batas akses per departemen bila kapal
   membesar dan punya storekeeper/bosun terpisah.
