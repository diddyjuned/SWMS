# Skrip Demo 5 Menit — Alur Bos (Model B + Fase 4)

Urutan demonstrasi lengkap ±5 menit memakai akun awal (kata sandi `swmskapal1`):
- Kru engine Kapal A: `peminta1` (kru — membuat **usulan**)
- Koordinator Kapal A: `kapal-a` (memfinalkan order & menerima)
- Gudang Pusat: `gudang` (cek stok & kirim)
- Kantor: `approver` (approve)

Siapkan browser kedua bila ingin menunjukkan dua sisi sekaligus; bila satu
browser, gunakan logout/login bergantian seperti langkah di bawah.

| Waktu | Langkah | Aksi & poin bicara |
|---|---|---|
| 0:00 | **1. Kru membuat usulan** | Login `peminta1` → **Katalog** (tab bawah) → cari “Baut Set M12” → pilih kartu + stepper jumlah. Tambah satu **barang bebas** “Baut Set — M12 x 50 ×50 pcs” (belum tentu ada di katalog). Kirim via bilah keranjang → dialog **Kirim Usulan ke Koordinator** (isi keperluan + mesin). Status: *Menunggu Koordinator*. Poin bicara: kru yang tahu barang & ukurannya; koordinator yang memutuskan. |
| 0:45 | **2. Koordinator memfinalkan** | Logout → login `kapal-a` → **Usulan Masuk** → buka usulan dari Andi → terlihat **stok di kapal** per baris → bila perlu ubah jumlah → **Jadikan Order Resmi**. Poin bicara: order keluar kapal hanya lewat koordinator; atribusi pengusul tetap tercatat. |
| 1:30 | **3. Gudang cek stok pusat** | Logout → login `gudang` → **Order Masuk** → detail order: bandingkan **Stok Pusat vs Stok di Kapal Pemesan**. Baris bebas: pilih **[Pakai barang yang ada]** bila kandidatnya cocok, atau **[Buat master baru]** (nama+ukuran terisi dari usulan) → **Simpan Pengecekan**. Poin bicara: barang baru tak pernah buntu; duplikat persis dicegah server. |
| 2:15 | **4. Kantor approve** | Logout → login `approver` → **Persetujuan** → detail: catatan gudang + kedua saldo stok → isi catatan → **Setujui**. Poin bicara: hanya approver kantor global yang boleh memutuskan, dan hanya setelah gudang mengecek. |
| 3:00 | **5. Kirim → terima di kapal** | Logout → login `gudang` → detail order → **Pengiriman ke Kapal**: isi jumlah dikirim + nomor surat pengantar → **Kirim ke Kapal** (stok pusat berkurang). Logout → login `kapal-a` → detail order → **Konfirmasi Terima** → status *Diterima di Kapal*, **stok Kapal A otomatis bertambah**. Poin bicara: terima parsial & selisih juga dicatat bila barang tiba sebagian. |
| 3:45 | **6. Pakai di kapal (offline)** | Masih sebagai koordinator (atau kru `peminta1`) → **Stok Kapal Saya** → **Catat Pemakaian** pada satu barang (jumlah, mesin, dipakai oleh). Aktifkan mode Offline DevTools → ulangi catat pakai → bar status menunjukkan antrean → matikan mode Offline / **Sinkron Sekarang** → tersinkron. Poin bicara: pemakaian onboard 1-klik, jalan offline, tanpa approval kantor — bedakan dari order distribusi. |
| 4:30 | Penutup | **Dashboard** kapal: jumlah jenis barang di kapal, order berjalan, dalam pengiriman. **Pelacakan**: cari nomor order → timeline lengkap siapa/kapan/status (usulan → final → cek → approve → kirim → terima). |

Penutup yang disarankan: “Stok selalu dari ledger, tidak ada stok negatif,
setiap aksi teraudit, dan semua operasi offline tetap aman di antrean perangkat
sampai server menerimanya. Kru mengusulkan, koordinator memfinalkan, gudang
pusat memeriksa dan mengirim, kantor menyetujui.”
