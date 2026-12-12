export default function OfflinePage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
        Anda sedang offline
      </h1>
      <p className="text-slate-600 dark:text-slate-300">
        Koneksi internet tidak tersedia. Data yang terakhir tersinkronisasi
        tetap dapat dibuka dari aplikasi, dan operasi baru akan masuk
        antrean untuk dikirim otomatis saat koneksi pulih.
      </p>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        SWMS Kapal akan menyinkronkan antrean secara otomatis ketika
        koneksi tersedia kembali.
      </p>
    </main>
  );
}
