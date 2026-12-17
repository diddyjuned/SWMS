import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  ClipboardCheck,
  ClipboardList,
  LifeBuoy,
  Package,
  PackagePlus,
  Search,
  TriangleAlert,
  UserCog,
  Wifi,
} from "lucide-react";
import { Camera } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/dal";
import { SEED_PHOTO_CREDITS } from "@/lib/seedPhotoCredits";
import Badge from "@/components/ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";

const ROLE_GUIDES = [
  {
    role: "PEMOHON",
    icon: ClipboardList,
    title: "Pemohon Barang",
    steps: [
      "Order Barang: pilih barang dari katalog Gudang Pusat beserta jumlahnya (nomor REQ-… terbit otomatis, status Order Diajukan). Siapkan juga mesin/aset tujuan bila ada.",
      "Pantau di Order Kapal Saya — timeline menampilkan order diajukan, dicek Gudang Pusat, diputuskan kantor, dikirim, dan diterima di kapal.",
      "Bila gudang menandai Perlu Pengadaan, catatan gudang tampil di detail; order tetap menunggu keputusan kantor.",
      "Setelah status Dalam Pengiriman, periksa barang yang tiba lalu tekan Konfirmasi Terima di Kapal agar masuk ke Stok Kapal Saya (SELESAI).",
      "Lacak dokumen/barang kapan saja lewat Pelacakan, dan cek saldo kapal di Stok Kapal Saya.",
    ],
  },
  {
    role: "GUDANG",
    icon: Package,
    title: "Petugas Gudang Pusat",
    steps: [
      "Barang Masuk: catat barang dari supplier yang masuk ke Gudang Pusat (nomor surat, tanggal, pengirim, item & jumlah, foto surat bila ada). Stok pusat bertambah setelah tersinkron.",
      "Order Masuk: periksa stok pusat vs diminta dari semua kapal; bila kurang centang Perlu Pengadaan dan isi catatan, lalu Simpan Pengecekan.",
      "Pengiriman: pada order Disetujui Kantor, isi jumlah dikirim (boleh sebagian, tidak boleh melebihi stok pusat/sisa disetujui) dan nomor surat pengantar bila ada, lalu Kirim ke Kapal.",
      "Darurat pusat: gunakan hanya untuk kebutuhan mendesak di pusat — stok langsung terpotong dan wajib ditinjau approver/admin.",
      "Stok Opname: buat sesi, hitung fisik per rak pusat, simpan draft, ajukan, lalu posting setelah disetujui kantor.",
      "Cari barang & rak Gudang Pusat lewat Inventaris; badge merah menandakan di bawah stok minimum.",
    ],
  },
  {
    role: "APPROVER",
    icon: ClipboardCheck,
    title: "Approver",
    steps: [
      "Persetujuan: buka daftar DIAJUKAN (terlama dulu), periksa stok vs diminta dan catatan/perlu pengadaan dari gudang.",
      "Setujui atau Tolak wajib dengan catatan — keputusan hanya dapat diambil sekali per permintaan/sesi.",
      "Perlu Ditinjau: periksa catatan Barang Keluar Darurat dan tandai Sudah Ditinjau bila sudah sesuai.",
      "Stok Opname: periksa ringkasan selisih sebelum menyetujui/menolak hasil opname yang diajukan.",
      "Notifikasi masuk untuk permintaan baru yang menunggu? Buka ikon lonceng untuk keputusan dan darurat yang perlu perhatian.",
    ],
  },
  {
    role: "ADMIN",
    icon: UserCog,
    title: "Administrator",
    steps: [
      "Pengguna: tambah akun dengan role yang benar dan nonaktifkan akun yang tidak dipakai lagi (akun sendiri tidak dapat dinonaktifkan).",
      "Master Barang & Rak: kelola kode (otomatis), nama, ukuran/spesifikasi, satuan, kategori, stok minimum, dan rak Gudang Pusat/bin.",
      "Perlu Ditinjau: ikut meninjau barang keluar darurat bersama approver.",
      "Stok Opname: awasi seluruh sesi dan hasil postingnya; seluruh aksi penting tercatat di audit log dan dapat dilacak.",
      "Ganti kata sandi akun awal menjadi kata sandi asli, lalu nonaktifkan akun awal yang tidak diperlukan.",
    ],
  },
] as const;

export default function BantuanPage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <BantuanContent />
    </Suspense>
  );
}

async function BantuanContent() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          <LifeBuoy className="h-6 w-6" aria-hidden="true" />
          Bantuan
        </h1>
        <p className="mt-1 text-sm text-secondary dark:text-slate-400">
          Panduan singkat per peran. Anda masuk sebagai {user.nama} ({user.role}).
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {ROLE_GUIDES.map((guide) => (
          <Card key={guide.role} className={guide.role === user.role ? "ring-2 ring-accent" : undefined}>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <guide.icon className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                <CardTitle>{guide.title}</CardTitle>
                {guide.role === user.role ? (
                  <Badge variant="accent">Peran Anda</Badge>
                ) : null}
              </div>
              <CardDescription>Role: {guide.role}</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-200">
                {guide.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Wifi className="h-5 w-5 text-accent" aria-hidden="true" />
            <CardTitle>Offline & Sinkronisasi</CardTitle>
          </div>
          <CardDescription>
            Aplikasi tetap dapat dipakai saat internet kapal terputus.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-200">
            <li>
              Semua aksi tersimpan dulu di perangkat (antrean/outbox) lalu
              terkirim otomatis saat koneksi tersedia — halaman{" "}
              <strong>Sinkronisasi</strong> menampilkan status tiap operasi.
            </li>
            <li>
              Bar status di atas menampilkan Online/Offline, jumlah antrean,
              dan waktu sinkronisasi terakhir. Tekan{" "}
              <strong>Sinkron Sekarang</strong> untuk mengirim segera.
            </li>
            <li>
              Stok yang ditampilkan offline adalah stok terakhir
              tersinkronisasi, bukan jaminan stok aktual. Transaksi offline
              baru resmi setelah diterima server; konflik stok akan tampil
              sebagai CONFLICT dengan alasannya.
            </li>
            <li>
              Jangan menghapus data browser/aplikasi sebelum antrean
              tersinkron — antrean hanya terhapus setelah server menerima.
            </li>
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Search className="h-5 w-5 text-accent" aria-hidden="true" />
            <CardTitle>Pelacakan, Dashboard & Ekspor</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-200">
            <li>
              <PackagePlus className="mr-1 inline h-4 w-4" aria-hidden="true" />
              Cari nomor permintaan/surat atau nama barang di{" "}
              <strong>Pelacakan</strong> untuk timeline lengkap dan rak Gudang Pusat.
            </li>
            <li>
              <TriangleAlert className="mr-1 inline h-4 w-4" aria-hidden="true" />
              Dashboard merangkum total barang, stok di bawah minimum,
              permintaan menunggu approval/pengeluaran, dan mutasi terbaru.
            </li>
            <li>
              Ekspor CSV mutasi tersedia di Dashboard dan detail barang
              (khusus ADMIN/GUDANG).
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-accent" aria-hidden="true" />
            <CardTitle>Kredit Foto Produk</CardTitle>
          </div>
          <CardDescription>
            Foto ilustrasi generik dari sumber berlisensi bebas — bukan foto
            part persis. Foto asli gudang menggantikannya bertahap lewat form
            master barang.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-200">
            {SEED_PHOTO_CREDITS.map((credit) => (
              <li key={`${credit.itemNama}-${credit.sourceUrl}`}>
                <a
                  href={credit.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground hover:text-accent hover:underline"
                >
                  {credit.title}
                </a>{" "}
                oleh{" "}
                {credit.creatorUrl ? (
                  <a
                    href={credit.creatorUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-accent hover:underline"
                  >
                    {credit.creator}
                  </a>
                ) : (
                  credit.creator
                )}{" "}
                —{" "}
                <a
                  href={credit.licenseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-accent hover:underline"
                >
                  {credit.licenseLabel}
                </a>{" "}
                untuk barang {credit.itemNama}.
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </main>
  );
}
