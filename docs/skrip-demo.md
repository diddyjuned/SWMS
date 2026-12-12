# SWMS Kapal — Skrip Demo 5 Menit

Urutan demonstrasi lengkap ±5 menit memakai akun awal (kata sandi `swmskapal1`):
`peminta1`, `gudang`, `approver`. Siapkan browser kedua bila ingin menunjukkan dua sisi sekaligus; bila satu browser, gunakan logout/login bergantian seperti langkah di bawah.

| Waktu | Langkah | Aksi & poin bicara |
|---|---|---|
| 0:00 | **1. Login** | Login sebagai `peminta1` → langsung ke Beranda Peminta. Tunjukkan sidebar hanya berisi menu Peminta. |
| 0:30 | **2. Pencarian barang** | **Pelacakan** → cari `Flow` → kartu barang menampilkan lokasi rak (RAK-A01) & stok. Atau Inventaris tidak tersedia untuk peminta — pelacakan adalah jalurnya. |
| 0:45 | **3. Barang masuk** | Logout → login `gudang` → **Barang Masuk → Input Barang Masuk**: nomor surat `SPG-2026-001`, pengirim “PT Contoh”, tambah 2 item + jumlah, lampirkan foto surat kecil → Simpan. Tunjukkan detail receipt & stok bertambah. |
| 1:45 | **4. Membuat permintaan** | Logout → login `peminta1` → **Permintaan Saya → Buat Permintaan**: Flow Control 1/2″ ×2 + Counter Balance 3/8″ ×1, keperluan “Perawatan rutin mesin” → Ajukan. Nomor `REQ-…` terbit, status DIAJUKAN. |
| 2:15 | **5. Approval** | Login `gudang` → **Permintaan** → detail: tunjukkan stok vs diminta → Simpan Pengecekan. Login `approver` → **Persetujuan** → detail (catatan gudang terlihat) → isi catatan → **Setujui**. |
| 3:00 | **6. Pengeluaran barang** | Login `gudang` → detail permintaan yang sama → bagian **Keluarkan Barang**: keluarkan sebagian (mis. FC 2, CB 1) → Keluarkan Barang. Tunjukkan stok berkurang. |
| 3:30 | **7. Konfirmasi penerimaan** | Login `peminta1` → detail permintaan → **Konfirmasi Terima** → status SELESAI, timeline lengkap sampai “Diterima peminta”. |
| 4:00 | **8. Dashboard & pelacakan** | **Dashboard**: kartu ringkasan & 10 mutasi terbaru. **Pelacakan**: cari nomor `REQ-…` tadi → timeline siapa/kapan/status. Unduh **Ekspor CSV** (sebagai gudang/admin) bila waktu memungkinkan. |
| 4:30 | **9. Offline & sinkronisasi** | Aktifkan mode Offline DevTools (atau matikan Wi-Fi) → sebagai `peminta1` buat permintaan lain → bar status menunjukkan **1 antrean** → matikan mode Offline (atau tekan **Sinkron Sekarang**) → antrean terkirim otomatis, permintaan muncul di server. Tutup dengan halaman **Sinkronisasi** bila ada kegagalan untuk menunjukkan pesan penyebabnya. |

Penutup yang disarankan: “Stok selalu dari ledger, tidak ada stok negatif, setiap aksi teraudit, dan semua operasi offline tetap aman di antrean perangkat sampai server menerimanya.”
