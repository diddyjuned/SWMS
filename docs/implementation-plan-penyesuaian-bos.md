# Implementation Plan — Penyesuaian Bos (Fase 4): Koordinator Kapal, Filter Departemen, Order Barang Bebas, dan Penjaga Duplikat Master Barang

> **Status:** **SELESAI diimplementasikan Fase 4A–4D (2026-12-13)** — lihat §8
> catatan implementasi. Dokumen ini adalah
> delta di atas **Model B** (`docs/model-b.md`) yang sudah dibangun — bukan
> pengganti dan bukan rombak. Alur inti Bos tidak berubah:
> **order di kapal → gudang pusat cek stok → approve kantor → pengiriman → terima di kapal.**
> Prinsip wajib tetap: stok 100% dari ledger `stock_movements`, semua mutasi
> lewat `POST /api/sync` ber-`client_uuid`, audit trail, migrasi **aditif**.

---

## 1. Keputusan Terkunci (dari Bos/user, 2026-12-13)

1. **6 orang tersebar di kapal + darat.** Crew Gudang hanya di **Gudang Pusat (darat)**.
   Di kapal **tidak ada role Gudang onboard**; yang accountable di kapal adalah **Koordinator**.
2. **Koordinator adalah satu-satunya akun kapal yang boleh memfinalkan order
   keluar dan mengonfirmasi penerimaan.** Kru pemboran/engine/deck tetap
   PEMINTA biasa: memilih barang dari katalog dan mengirim **usulan internal
   kapal** kepada koordinator (bukan order ke gudang pusat), melihat stok &
   riwayat kapal, mencatat pemakaian, meminjam tools. Koordinator memeriksa
   usulan (termasuk stok di kapal), dapat mengubah jumlah/menolak dengan
   catatan, lalu memfinalkannya menjadi order resmi. Detail §2.3 dan Fase 4C.
3. **Departemen Engine/Deck hanya filter tampilan**, bukan batas keras. Kru engine
   tetap boleh mengusulkan/menggunakan barang deck dan sebaliknya; filter hanya
   menentukan tampilan default katalog.
4. **Order boleh berisi barang yang belum ada di katalog** ("baris bebas":
   nama + ukuran + satuan + jumlah). Gudang pusat membuatkan/memautkan master
   barang pada tahap cek stok, sebelum approval kantor.
5. **Kode barang selalu otomatis dari sistem** (`BRG-xxxx`) dan tidak dapat diubah.
   Tidak ada lagi input kode manual oleh petugas.
6. **Pembuatan master barang wajib melewati cek duplikat** (cari dulu, baru buat).
   Restock barang yang sudah ada **bukan** Tambah Barang.
7. Tahap penutup wajib: katalog seed diganti ke barang kecil kapal ala Bos,
   dokumentasi & skrip demo dibersihkan dari sisa era hybrid.

---

## 2. Dua Pertanyaan Terbuka — Analisis & Keputusan

### 2.1 Apakah `Location` dihapus karena gudang utama sudah di darat?

**Keputusan: TIDAK dihapus — maknanya dipertahankan sebagai rak/bin di dalam
Gudang Pusat.** Temuan dari kode:

- `Location` hari ini sudah berdimensi `kapalId` dan handler-nya
  (`LOCATION_CREATE/UPDATE/DELETE`) sudah memaksa pemiliknya = Gudang Pusat
  (`assertPusatKapal`, `src/lib/sync/handlers.ts`). Seed membuat 6 rak milik
  `GDG-PUSAT` (`RAK-A01` … `RAK-C02`), bukan milik kapal operasional.
- Fungsinya di Model B adalah **fisik di pusat**: petugas gudang menemukan barang
  saat putaway Barang Masuk, picking untuk pengiriman, dan opname per rak.
  Menghapusnya menghilangkan informasi itu tanpa keuntungan — gudang tetap
  gudang fisik yang punya rak/lemari/bin, apalagi isinya barang kecil (baut,
  seal, kunci) yang justru paling butuh penanda kotak/rak.
- Stok di kapal sengaja **tanpa dimensi rak** (`stock_movements` per kapal per
  item). Itu tetap dipertahankan: rak onboard (gudang kapal, locker engine)
  hanya akan dibuat bila pilot nanti membutuhkannya — di luar cakupan tahap ini.

Perubahan yang dilakukan hanya penamaan & kejelasan, tanpa perubahan skema:

- Label UI di semua tempat diganti dari generik “Lokasi” menjadi
  **“Rak Gudang Pusat”** (menu, form barang, detail, pelacakan, opname pusat).
- Kru kapal tidak pernah mengelola rak; bila rak tampil di detail katalog
  kapal, labelnya eksplisit “Rak di Gudang Pusat” agar tidak tertukar dengan
  tempat penyimpanan di kapal.
- Hapus rak tetap hanya bila tidak dipakai barang (sudah ditegakkan handler).
  Gudang kecil boleh memakai 1 rak (“RAK-UMUM”) atau membiarkan barang
  “Tanpa lokasi” — tidak dipaksa.

### 2.2 Barang yang sudah diterima di kapal: sekali pakai atau reusable?

Tiga lapisan berbeda yang sering tercampur — ketiganya reusable dengan cara
berbeda:

| Lapisan | Sifatnya | Perilaku di aplikasi |
|---|---|---|
| **Master barang (katalog pusat)** | Reusable tanpa batas | Item tetap ada di katalog; bisa di-order ulang kapal mana pun, di-restock lewat Barang Masuk, ditransfer antar-kapal. |
| **Unit fisik barangnya** | Tergantung jenisnya (lihat bawah) | Aplikasi tidak mengklasifikasikan “sekali pakai”; **jalur pencatatan** yang dipilih pengguna yang menentukan efek stok. |
| **Saldo stok di kapal** | Angka hidup | Bertambah dari penerimaan/transfer masuk/stok awal/opname; berkurang dari pemakaian/transfer keluar/opname. Baris bersaldo 0 **tetap tampil** di Stok Kapal Saya (ia pernah bermutasi di kapal) dan ditandai “Habis”. |

Jalur per jenis barang di kapal:

- **Habis pakai / terpasang** (baut set, seal, gasket, filter, kawat las,
  elektroda, piston yang dipasang ke mesin): dicatat 1-klik lewat
  `VESSEL_CONSUME` (`catatan` berisi mesin/pemakai/keperluan). Saldo berkurang
  permanen; riwayatnya abadi di ledger. Kata “sekali pakai” artinya fisiknya
  habis, bukan record-nya hilang.
- **Dipakai berulang dan kembali** (kunci-kunci, perkakas): saldo **tidak berubah**
  saat dipakai; pinjam/kembali dicatat lewat `ToolLoan` di luar ledger.
  Ketersediaan = saldo − pinjaman aktif. Rusak/hilang dicatat lewat pemakaian/
  penyesuaian opname agar saldo berkurang.
- **Sisa/bekas yang masih layak disimpan lagi** (mis. spare bekas yang dicopot
  tapi masih bagus): tidak ada op khusus di tahap ini; pengembaliannya ke stok
  dilakukan jujur lewat **opname kapal** (hasil hitung > saldo sistem =
  penyesuaian positif), tercatat di audit.

Perbaikan lifecycle yang masuk tahap ini (temuan saat audit):

- Barang yang **dinonaktifkan di katalog pusat** saat ini tidak bisa dicatat
  pemakaiannya di kapal (`VESSEL_CONSUME` menolak item nonaktif) padahal saldo
  fisiknya masih ada di kapal. Diubah: pemakaian/transfer **keluar** dari saldo
  kapal tetap boleh untuk item nonaktif; yang diblokir hanya order/pengiriman
  **baru** untuk item itu.
- Daftar Stok Kapal Saya dikelompokkan/difilter **Ada stok** dan **Habis (0)**.

### 2.3 Konsep “Usulan Kru → Final Order Koordinator”

**Keputusan: diadopsi.** Kru menyiapkan kebutuhan (katalog maupun baris
bebas) sebagai usulan internal kapal; koordinator-lah yang memfinalkan usulan
tersebut menjadi order resmi ke Gudang Pusat. Alasannya pembagian keahlian:
kru paling tahu barang dan ukurannya, koordinator paling tahu stok kapal,
prioritas, dan duplikasi antar-kru. Tahap internal ini **tidak terlihat**
gudang pusat/approver — setelah finalisasi, alur Bos lama berjalan apa adanya.

- Istilah UI dibedakan tegas: kru menekan **“Kirim Usulan ke Koordinator”**;
  koordinator menekan **“Jadikan Order Resmi”**. Kata “checkout/order” hanya
  untuk aksi final koordinator.
- Atribusi per baris (`pengusul`, catatan/mesin tujuan pengusul) dipertahankan
  ke order resmi lewat audit & metadata, sehingga detail teknis dari kru
  tidak hilang saat difinalkan. Perubahan jumlah oleh koordinator tercatat
  (jumlah usulan vs jumlah final berbeda di audit).
- Batasan sadar: usulan antar-perangkat baru terlihat koordinator setelah
  perangkat pengusul tersinkron (jendela hotspot); MVP satu usulan =
  satu order final (penggabungan banyak usulan menjadi satu order belum
  didukung); usulan yang sudah terkirim tidak dapat diedit — pengusul menarik
  kembali lalu membuat baru (draf lokal tetap hidup di keranjang persisten).
- Koordinator tetap dapat membuat order langsung tanpa usulan untuk
  kebutuhannya sendiri.

---

## 3. Cakupan Perubahan (Fase 4A–4D, berurutan per commit kecil)

### Fase 4A — Koordinator, izin per jabatan, departemen sebagai filter, ganti sandi

**Skema (migrasi aditif):**

- `users.is_koordinator BOOLEAN NOT NULL DEFAULT false` — hanya bermakna untuk
  PEMINTA kapal operasional; server menolak `is_koordinator=true` untuk role
  lain. Boleh lebih dari satu koordinator per kapal (cadangan shift), tanpa
  unique constraint.

**Matriks izin akun kapal (ditegakkan server, bukan hanya UI):**

| Aksi | Koordinator | Kru (pemboran/engine/deck) |
|---|---|---|
| Membuat order (`REQUEST_CREATE`) | ✅ | ❌ CONFLICT “hanya koordinator” |
| Konfirmasi terima (`REQUEST_CONFIRM_RECEIPT`) | ✅ | ❌ CONFLICT “hanya koordinator” |
| Lihat stok & riwayat order kapal | ✅ | ✅ (level kapal, tetap) |
| Catat pemakaian (`VESSEL_CONSUME`) | ✅ | ✅ |
| Pinjam/kembalikan tools | ✅ | ✅ |
| Buat sesi + posting opname kapal | ✅ | ❌ buat/posting; hitung (`SAVE_COUNTS`) tetap boleh |
| Transfer/retur antar-kapal (`STOCK_TRANSFER`) | ✅ | ❌ |
| Buat & kirim usulan internal (`PROPOSAL_CREATE`) | ✅ | ✅ |
| Tarik usulan sendiri yang belum difinalkan (`PROPOSAL_WITHDRAW`) | ✅ | ✅ (milik sendiri) |
| Finalisasi usulan → order resmi (`PROPOSAL_FINALIZE`) | ✅ | ❌ CONFLICT |
| Tolak usulan dengan catatan (`PROPOSAL_REJECT`) | ✅ | ❌ |

**Visibilitas UI per jabatan (server tetap penegak utama):**

- Kru (non-koordinator) tidak melihat tombol/CTA order keluar: “Order ke
  Gudang” (dashboard, beranda peminta, halaman Order Saya, Stok Kapal Saya),
  tombol Terima pada detail order, form Transfer, dan (Fase 4C) input Stok
  Awal. Sebagai gantinya kru melihat CTA **“Buat Usulan”** ke katalog.
- Koordinator melihat CTA order keluar sebagaimana sekarang, di samping
  antrean usulan masuk.
- `RequestItemsTable`: tautan ke `/barang/[id]` hanya untuk ADMIN/GUDANG
  (route `/barang` memang khusus mereka di `src/proxy.ts`); PEMINTA/APPROVER
  melihat nama barang tanpa tautan — menutup bug klik item yang selama ini
  berakhir di `?akses=ditolak`. Persiapan Fase 4C: kunci baris memakai `id`
  baris (bukan `itemId`) dan `itemId` nullable ditampilkan sebagai baris bebas.
- Layar cek gudang dan **persetujuan (approver)** menampilkan dua saldo per
  item: **Stok Gudang Pusat** dan **Stok di Kapal Pemesan** (`getStockMap`
  untuk `request.kapalId`), agar approver tidak menyetujui barang yang di
  kapal sebenarnya masih ada. Teks keliru “gudang kapal” pada halaman
  persetujuan diganti “Gudang Pusat”.

`OPERATION_ROLES` tetap berbasis role; pemeriksaan jabatan dilakukan di dalam
handler (pola yang sama seperti pengecekan eksplisit `VESSEL_CONSUME` hari ini).

**Departemen menjadi filter tampilan:**

- Hapus blokir departemen di server (`assertItemsFromPusat`, `VESSEL_CONSUME`,
  `TOOL_LOAN_CREATE`, `STOCK_TRANSFER`): tidak ada lagi penolakan lintas
  departemen.
- Katalog order mempunyai chip departemen: default = departemen pengguna,
  pilihan **Semua** selalu tersedia.
- **Pencarian, kategori, departemen, dan urutan FEFO di katalog adalah
  filter client-side instan** di `CatalogOrderForm` — bukan navigasi GET
  server-side seperti sekarang (form `method="get"` + chip `Link`): saat
  kapal offline, perubahan kata kunci/kategori tidak boleh jatuh ke
  `/~offline`. Sumber data katalog di client: snapshot server awal, lalu
  katalog lokal Dexie (`items` + saldo `stocksByKapal`) yang dimuat ulang
  setiap sinkronisasi/mount. Keranjang tetap di `orderDraft` (Fase 4D);
  submit tetap lewat outbox seperti sekarang.
- Snapshot offline mengirim **seluruh** katalog pusat ke kapal; penyaringan
  departemen dilakukan di UI sesuai preferensi pengguna.
- `departemen` item & pengguna tetap ada sebagai klasifikasi/filter.

**Ganti kata sandi mandiri (online-only):** halaman akun (semua role) —
verifikasi sandi lama (bcrypt), sandi baru mengikuti kebijakan pembuatan
pengguna, audit `PASSWORD_CHANGED` tanpa metadata sensitif, sesi lain
dibiarkan (MVP). **Wajib dieksekusi sebagai Server Action/route khusus,
bukan `POST /api/sync`/outbox:** sandi tidak boleh masuk payload Dexie/
IndexedDB (`src/offline/dexie/index.ts` melarang password/session tersimpan
di sana). Saat offline halaman menampilkan pesan “butuh koneksi”.

**Panel akun demo di `/login` diselaraskan dengan seed:** daftar akun uji
cobaan yang masih menampilkan `approver-a`, `gudang2`, `approver-b`
(akun yang sudah tidak ada di Model B) diganti tepat dengan 6 akun pilot
Fase 4A beserta label barunya (Kapal — koordinator & kru; Gudang Pusat;
Kantor). Dilakukan bersama seed 6 orang, bukan ditunda ke bersih-bersih
dokumen.

**Seed akun pilot 6 orang** (database fresh; nama contoh, diganti nama asli):
koordinator + kru pemboran + engine + deck pada kapal yang sama
(PEMINTA), 1 GUDANG pusat, 1 APPROVER global. Akun demo lama yang tidak
terpakai tidak dibuat.

### Fase 4B — Penjaga duplikat master barang, kode otomatis, jalur restock

**Helper server `findItemDuplicates` (di `src/lib/items.ts` atau sejenis):**
membandingkan kandidat terhadap katalog pusat dengan normalisasi
(huruf kecil, trim, spasi ganda→satu, `×`/`x` diseragamkan, tanda baca umum
dibuang; sinonim satuan minimal: `buah`→`pcs`).

- **Persis sama** (nama ternormalisasi + spesifikasi/ukuran ternormalisasi +
  satuan ternormalisasi): `ITEM_CREATE` ditolak CONFLICT dengan pesan berisi
  kode & nama barang yang sudah ada. Berlaku juga saat membuat master dari
  baris bebas dan dari form Barang Masuk.
- **Mirip** (nama sama & token angka ukuran sama, atau `kodeImpa`/`partNumber`
  sama): create tetap boleh, tetapi dicatat di `audit_logs` metadata
  `possibleDuplicateOfIds` dan UI wajib menampilkan peringatan sebelum submit.

**Perubahan form & aturan master:**

- Field kode manual dihapus dari UI; server selalu generate. Payload lama
  yang masih membawa kode diterima demi kompatibilitas antrean offline, tetapi
  nilainya diabaikan untuk create baru (keputusan sadar, dicatat di audit).
- Edit: kode terkunci — perubahan kode ditolak server. Satuan memakai daftar
  pilihan baku (pcs, set, pack, kg, liter, meter, roll, kaleng, box, lain:
  teks bebas) dan **tidak dapat diubah setelah barang punya mutasi**.
- Halaman tambah barang menjadi **“Cek & Tambah Barang Baru”**: panel pencarian
  katalog (termasuk yang nonaktif) tampil lebih dulu dengan kartu
  barang+stok+rak; hasil nonaktif menawarkan “Aktifkan kembali”.
- Form Barang Masuk: picker searchable (ketik nama/ukuran) dan tombol per baris
  **“Belum ada? Buat master baru”** — mini-form inline dengan cek duplikat yang
  sama; master yang baru dibuat langsung terpilih di baris penerimaan tanpa
  kehilangan isian surat.
- Detail barang menampilkan “dibuat oleh/kapan” dari audit, dan saldo per
  lokasi/kapal untuk konteks petugas baru.

### Fase 4C — Order barang bebas & visibilitas pengadaan/restock

**Skema (migrasi aditif):**

- `request_items.item_id` menjadi nullable.
- Kolom baru: `nama_bebas`, `ukuran_bebas`, `satuan_bebas` (nullable) — terisi
  hanya untuk baris bebas; setelah tertaut ke master, `item_id` terisi dan
  kolom bebas dipertahankan sebagai teks asal permintaan.
- `requests.estimasi_tersedia_pada` (tanggal, nullable, opsional): diisi gudang
  saat pengadaan diperkirakan; tampil ke kapal. Tanpa modul PO/RFQ.
- Tabel internal kapal `ship_proposals`: `kapal_id`, `pengusul_id`,
  `keperluan` (header), `status` (`MENUNGGU_KOORDINATOR`, `DIFINALKAN`,
  `DITOLAK`, `DITARIK`), `mendesak` boolean, `catatan_koordinator`,
  `final_request_id` (nullable, unik), `client_uuid` unik, timestamps.
- Tabel `ship_proposal_items`: `proposal_id` (cascade), `item_id` nullable,
  `nama_bebas/ukuran_bebas/satuan_bebas` nullable, `jumlah`, `catatan`
  (mesin/keperluan per baris, opsional). Tanpa unique `[proposal, item]` —
  penggabungan baris sejenis dilakukan aplikasi saat finalisasi.
- Dexie versi +1: tabel `proposals` + `proposalItems` untuk snapshot offline
  usulan kapal (kru: miliknya; koordinator: seluruh kapal), di samping
  `orderDraft` Fase 4D.

**Payload & handler:**

- `REQUEST_CREATE` menerima campuran baris: `{ item_id, jumlah }` **xor**
  `{ nama_bebas, ukuran_bebas, satuan_bebas, jumlah }` (Zod refine tepat satu).
  Pada order resmi baris bebas hanya dibuat koordinator (langsung atau lewat
  finalisasi usulan, Fase 4A berlaku); divalidasi >0 dan menyimpan teks apa
  adanya — order/usulan bebas tetap bisa offline penuh.
- **Usulan internal (§2.3):**
  - `PROPOSAL_CREATE` (semua PEMINTA kapal operasional): payload baris
    katalog dan/atau bebas (skema sama dengan baris order), `keperluan`,
    `mendesak` opsional. Status awal `MENUNGGU_KOORDINATOR`; notifikasi ke
    akun koordinator kapal yang sama. Draf lokal hidup di `orderDraft`
    sebelum dikirim — MVP tidak punya op edit usulan terkirim (tarik →
    buat baru).
  - `PROPOSAL_WITHDRAW` (pengusul sendiri, hanya saat masih menunggu):
    status `DITARIK`, audit tercatat.
  - `PROPOSAL_FINALIZE` (koordinator kapal pemilik usulan saja): payload
    opsional penyesuaian per baris (`jumlah_final`, 0 = buang baris) +
    catatan. Dalam satu transaksi: kunci usulan → buat `GoodsRequest`
    (`pemintaId` = koordinator, `keperluan` dari usulan, audit
    `REQUEST_CREATED` dengan metadata `proposalId` dan atribusi per baris:
    pengusul, jumlah usulan, jumlah final, catatan) → buat `request_items`
    yang **digabung per `item_id`** bila baris sejenis berulang → usulan
    menjadi `DIFINALKAN` dengan `final_request_id` → notifikasi pengusul +
    notifikasi gudang pusat seperti `REQUEST_CREATE` biasa. Pembuatan order
    dari usulan memakai helper internal yang sama dengan `REQUEST_CREATE`
    agar validasi dan notifikasi tidak terduplikasi. Satu usulan = satu
    order final (MVP).
  - `PROPOSAL_REJECT` (koordinator): catatan wajib, status `DITOLAK`,
    notifikasi pengusul.
  - Halaman: `/usulan` (kru: “Usulan Saya”; koordinator: antrean “Usulan
    Masuk” + miliknya), `/usulan/tambah` (katalog dipakai ulang dalam mode
    usulan), `/usulan/[id]` (detail, form finalisasi/tolak untuk
    koordinator, status & alasan untuk pengusul; kartu usulan menampilkan
    **stok di kapal** per baris agar koordinator bisa membatalkan kebutuhan
    yang ternyata sudah ada di kapal). Route `/usulan` khusus PEMINTA di
    `src/proxy.ts`.
- **Cek gudang**: untuk tiap baris bebas, UI gudang menampilkan kandidat
  katalog otomatis (nama+ukuran ternormalisasi) dengan pilihan
  **[Pakai barang yang ada]** atau **[Buat master baru dari baris ini]**
  (nama/ukuran/satuan terisi dari permintaan; kategori/rak/stok minimum diisi
  gudang; cek duplikat Fase 4B berlaku). Penautan disimpan dalam transaksi
  `REQUEST_GUDANG_CHECK` yang sama (audit `ITEM_CREATED` bila buat baru +
  `REQUEST_GUDANG_CHECKED` dengan daftar tautan).
  - **Aturan tabrakan unique `[requestId, itemId]`:** bila penautan menautkan
    baris bebas ke `item_id` yang sudah ada sebagai baris lain pada order
    yang sama (atau dua baris bebas tertaut ke item yang sama), handler
    **menggabungkan** `jumlahDiminta` ke baris katalog yang sudah ada,
    menghapus baris bebasnya, dan mencatat audit `REQUEST_ITEM_MERGED`
    (teks bebas asal, jumlah digabung, item tujuan) — bukan error `P2002`.
    Penggabungan hanya diizinkan sebelum pengiriman pertama
    (`jumlahDikeluarkan = 0` di semua baris).
- `REQUEST_APPROVE` tidak berubah (global, wajib sudah dicek).
- Label turunan untuk kapal: `DISETUJUI && perluPengadaan` →
  **“Disetujui — menunggu pengadaan”** (+ estimasi bila ada).
- `REQUEST_ISSUE` menolak baris yang belum tertaut (`item_id` null) dengan
  pesan eksplisit; baris katalog lain tidak terpengaruh.
- Snapshot offline & pelacakan ikut membawa field bebas; ekspor CSV memuatnya
  untuk baris yang belum tertaut.

**UI order/usulan kapal:** keranjang katalog + penambah baris bebas
(“Barang lain yang belum ada di katalog”: nama, ukuran, satuan, jumlah)
dalam satu ringkasan; dialog ringkasan memisahkan bagian “Dari katalog” dan
“Barang baru”. Komponen katalog yang sama dipakai dalam dua mode:
`mode=order` (koordinator — submit `REQUEST_CREATE`) dan `mode=usulan`
(kru — submit `PROPOSAL_CREATE` dengan keperluan, mesin/catatan per baris,
dan tanda mendesak opsional). Tampilan kartu/tabel order untuk
baris bebas menunjukkan nama+ukuran bebas; tautan barang hanya muncul bila
`itemId` terisi dan peran boleh membuka `/barang/[id]`.

**Stok awal kapal (cut-off go-live):** op baru `VESSEL_STOCK_INITIAL`
(koordinator kapal saja): movement `MASUK` ref `STOK_AWAL` pada saldo kapal,
hanya untuk item yang **belum pernah bermutasi di kapal itu** (registrasi
pertama); koreksi setelahnya lewat opname. UI di Stok Kapal Saya dari snapshot
katalog offline.

### Fase 4D — Katalog barang kecil ala Bos, UI ukuran-first, keranjang persisten, bersih-bersih dokumen

- **Seed fresh diganti** ke stores kecil kapal: pengikat (baut set berbagai
  ukuran M6–M12 & panjangnya, mur, ring/washer), kunci & perkakas (kunci pas
  set, kunci ring set, kunci inggris, kunci L set, obeng set, tang, palu),
  seal & gasket (o-ring kit, mechanical seal, seal kit), las & gerinda
  (elektroda RB-26, kawat las, mata gerinda), filter & mesin (filter BBM/oli/
  udara, impeller, v-belt, busi, **piston dan ring piston set** — ukuran
  spesifik selalu lewat baris bebas/usulan), pemboran (item awal generik
  seperti mata bor set; **daftar finalnya menunggu contoh nyata dari Bos**,
  tidak mengarang nama teknis), listrik (sekering, MCB, relay, lampu, kabel
  ties), dek & keselamatan (tali, shackle, wire rope, cat, helm, sarung
  tangan, rompi). Ukuran selalu di nama/spesifikasi; `kodeImpa`/`partNumber`
  tetap opsional. Kredit foto seed diselaraskan dengan item yang dipertahankan.
- **Katalog kapal ukuran-first:** nama + ukuran menjadi headline kartu;
  kode internal kecil; IMPA/part number tidak ditampilkan di sisi kapal
  (tetap tampil di master gudang/admin). Placeholder pencarian berbunyi
  ukuran (“Cari baut M12, kunci pas, seal…”).
- **Keranjang persisten:** tabel Dexie baru `orderDraft` (versi skema +1,
  tanpa mengubah PK lama) menyimpan pilihan katalog & baris bebas per akun;
  dibersihkan hanya setelah submit tersinkron berhasil.
- **Navigasi mobile Shopee-first:** bilah bawah PEMINTA memakai tab
  **Katalog** sebagai aksi utama — varian per jabatan: koordinator
  (Dashboard, Katalog, Order Kapal, Stok Kapal) dan kru (Dashboard, Katalog,
  Usulan Saya, Stok Kapal); menu lengkap tetap di drawer. `AppShell`
  menerima penanda koordinator dari sesi pengguna.
- **Dashboard dibersihkan:** dua tombol yang selama ini sama-sama menuju
  `/stok-kapal` (“Stok Kapal Saya” dan “Catat Pemakaian”) digabung menjadi
  satu CTA “Stok & Catat Pemakaian”; CTA order mengikuti jabatan
  (koordinator: “Order ke Gudang”, kru: “Buat Usulan”).
- **Copywriting:** sisa istilah “gudang kapal” (termasuk di halaman
  persetujuan) diganti “Gudang Pusat”. Nama tampilan gudang dibaca dari
  `kapals.nama` di seed (“Gudang Pusat (Darat)”); penggantian menjadi
  “Gudang Eksplorasi (Pusat)” hanya bila Bos mengonfirmasikan nama itu —
  bukan hardcode di UI.
- **Dokumen dibersihkan:** `README.md` (bagian hybrid diganti alur aktif),
  `AGENTS.md` (paragraf kontradiktif dirapikan menjadi Model B + fase ini),
  `docs/alur-operasional.md` ditandai arsip historis yang jelas,
  `docs/skrip-demo.md` ditulis ulang persis 5 langkah Bos dengan akun
  koordinator/gudang/approver, sisa rujukan approver onboard di `multi-kapal.md`
  ditandai historis.

---

## 4. Rencana Pengujian

- **Unit:** normalisasi & deteksi duplikat (persis/mirip/IMPA-PN/nonaktif);
  validator baris bebas (xor item_id); matriks jabatan koordinator vs kru;
  panel akun demo `/login` sama persis dengan akun seed; `RequestItemsTable`
  tanpa tautan untuk PEMINTA/APPROVER dan kunci baris memakai `id`.
- **Integrasi (`sync.integration.test.ts`):** alur penuh dengan baris bebas
  (order → kandidat/tautkan → approve → barang masuk → kirim → terima oleh
  koordinator); alur usulan (kru buat usulan → koordinator finalisasi dengan
  penyesuaian jumlah → order resmi membawa atribusi pengusul); negatif: kru
  membuat order/confirm terima/finalisasi usulan (CONFLICT), koordinator
  kapal lain memfinalkan usulan (CONFLICT), tarik usulan yang sudah
  difinalkan (CONFLICT), kirim baris belum tertaut (CONFLICT), tautan baris
  bebas ke item yang sudah ada pada order sama **digabung** (jumlah terjumlah
  + audit `REQUEST_ITEM_MERGED`, bukan `P2002`), create master duplikat
  persis (CONFLICT), ubah kode (CONFLICT), ubah satuan setelah mutasi
  (CONFLICT), lintas departemen **berhasil**, item nonaktif tetap bisa
  dipakai dari saldo kapal, stok awal kedua untuk item yang sama (CONFLICT).
  Ganti sandi teruji tidak melewati outbox (tidak ada `operation_type`
  sandi; sandi tidak muncul di payload Dexie/audit).
- **Offline/Dexie:** keranjang bertahan melewati navigasi & reload; filter
  katalog (kata kunci/kategori/departemen) bekerja dari katalog lokal Dexie
  saat offline tanpa navigasi server; order berisi baris bebas tersinkron
  setelah tertaut di server; usulan kru tersinkron lalu terlihat koordinator
  setelah sinkron berikutnya.
- **Gate tiap fase:** `npm run lint`, `npx tsc --noEmit`, `npm run test:run`
  (integrasi dengan `TEST_DATABASE_URL`), `npm run build`.
- **Demo manual Bos:** dua kapal terisolasi — kru engine kapal A membuat
  usulan baut katalog + baut ukuran bebas → koordinator finalisasi →
  gudang tautkan/cek (stok pusat vs stok kapal A terlihat) → kantor approve →
  gudang terima stok supplier → kirim → koordinator terima → kru engine catat
  pakai; kapal B tidak melihat apa pun dari kapal A.

## 5. Urutan Eksekusi

Fase 4A (authz koordinator + departemen filter + ganti sandi) → 4B (duplikat &
kode & restock) → 4C (barang bebas & stok awal) → 4D (katalog/UI/dokumen).
Setiap fase commit terpisah dan lolos gate sebelum fase berikutnya.

## 6. Risiko & Batasan Sadar

- Koordinator tunggal adalah titik bottleneck; dimitigasi dengan izin lebih
  dari satu akun koordinator per kapal, antrean usulan terurut mendesak,
  dan draf kru yang bisa disiapkan kapan saja (koordinator hanya
  memfinalisasi, tidak mengetik dari nol). Usulan antar-perangkat baru
  terlihat setelah pengusul tersinkron — batasan offline per perangkat.
- Deteksi duplikat bersifat aplikasi (bukan unique constraint DB) — race antar
  dua create bersamaan masih mungkin; diasumsikan satu petugas gudang aktif,
  dan exact-match di dalam transaksi server tetap penegak utama.
- Tidak ada alat merge untuk duplikat lama; strategi tahap ini adalah
  pencegahan. Duplikat historis di katalog pilot dibersihkan manual sebelum
  go-live (nonaktifkan yang salah, pindahkan stok lewat opname).
- Tidak ada rak onboard, modul PO/RFQ, estimasi wajib, atau notifikasi eksternal
  (WA/email) di tahap ini — semuanya opsi lanjutan berbasis kebutuhan pilot.

## 7. Lampiran — Verifikasi Temuan Audit Kode (2026-12-13)

Hasil pemeriksaan satu per satu terhadap kode; semua temuan benar kecuali
nuansa pada #3/#6, dan nomor #7 tidak ada pada daftar asal.

| # | Temuan | Putusan verifikasi | Masuk plan di |
|---|---|---|---|
| 1 | Panel akun demo `/login` menampilkan `approver-a`, `gudang2`, `approver-b` yang sudah tidak ada di seed Model B (`src/app/login/page.tsx:188-195`) | ✅ **Benar** | Fase 4A (panel diselaraskan dengan seed 6 orang) |
| 2 | `RequestItemsTable` selalu menautkan ke `/barang/[id]` (diblokir proxy untuk PEMINTA/APPROVER) dan memakai `key={itemId}` (`RequestItemsTable.tsx:48,52`; `proxy.ts:11`) | ✅ **Benar** | Fase 4A (link per role) + 4C (key `id`, `itemId` nullable) |
| 3 | Filter katalog GET server-side: cari/ganti kategori gagal offline dan jatuh ke `/~offline`; lebih lambat dari pola instant | ✅ **Benar dengan nuansa** — halaman katalog yang pernah dikunjungi bisa tersaji dari cache SW, tetapi URL query baru (kata kunci lain) belum ter-cache sehingga gagal offline | Fase 4A (filter client-side + fallback Dexie) |
| 4 | Jebakan `@@unique([requestId, itemId])`: baris bebas yang ditautkan ke item yang sudah ada pada order sama akan kena `P2002` (`schema.prisma:277`) | ✅ **Benar** | Fase 4C (aturan gabung + audit `REQUEST_ITEM_MERGED`) |
| 5 | Ganti sandi jangan lewat Dexie/outbox — Dexie melarang password/session di IndexedDB (`offline/dexie/index.ts:98-101`) | ✅ **Benar** | Fase 4A (online-only Server Action) |
| 6 | Approval belum menampilkan stok kapal pemesan; tombol order/terima/transfer untuk kru; bottom-bar mobile tanpa Katalog; tombol ganda dashboard ke `/stok-kapal`; teks “gudang kapal” (`persetujuan/[id]/page.tsx:60-63,134`; `AppShell.tsx:218,476`; `dashboard/page.tsx:295-308`) | ✅ **Benar** untuk stok kapal, tombol jabatan, bottom-bar, duplikasi, dan teks. Khusus usulan nama “Gudang Eksplorasi (Pusat)”: **keputusan nama, bukan bug** — nama dibaca dari seed `kapals.nama` | Fase 4A (stok kapal di approval/cek, UI jabatan) + 4D (bottom-bar Katalog, dashboard, copywriting) |
| 8 | Item piston/ring piston (disebut eksplisit Bos) dan item pemboran belum ada di daftar seed Fase 4D | ✅ **Benar** | Fase 4D (piston & ring piston ditambah; daftar pemboran final menunggu contoh nyata Bos) |

## 8. Catatan Implementasi (2026-12-13)

- Migrasi aditif tunggal `20261213160000_fase4_penyesuaian_bos`
  (`users.is_koordinator`, `request_items.item_id` nullable + kolom bebas,
  `requests.estimasi_tersedia_pada`, tabel `ship_proposals` +
  `ship_proposal_items`). Jalankan `prisma migrate deploy` sebelum demo.
- **Deviasi sadar dari teks plan awal:** (1) seed Fase 4D **menambah** stores
  kecil Bos ke katalog yang ada (83 item), bukan mengganti total — agar
  riwayat demo Model B dan foto hero tetap valid; (2) usulan MVP bersifat
  *submit-only* (tarik → buat baru; tidak ada op edit usulan terkirim;
  draf hidup di keranjang Dexie `orderDrafts`); (3) finalisasi satu usulan =
  satu order (penggabungan banyak usulan belum didukung); (4) filter katalog
  client-side memakai snapshot server lalu katalog Dexie lokal bila terisi.
- Akun seed: `kapal-a`/`kapal-b` kini koordinator, `peminta1` kru ENGINE,
  `peminta3` kru DECK.
- Verifikasi otomatis: lint, `tsc`, unit test, dan integration test Fase 4
  (baru, di `sync.integration.test.ts`) — integration suite hanya benar-benar
  jalan bila `TEST_DATABASE_URL` disetel; jalankan di schema `swms_test`
  yang sudah termigrasi sebelum pilot/demo Bos.
