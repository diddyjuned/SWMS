/**
 * Skeleton global untuk navigasi: tampil seketika saat pindah halaman
 * (terutama di dev yang tidak melakukan prefetch), sehingga perpindahan
 * terasa responsif dan tidak menunggu layar lama membeku. Deterministik
 * (tanpa tanggal/angka acak) agar aman untuk prerender Cache Components.
 */
export default function Loading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8"
    >
      <div className="flex flex-col gap-2">
        <div className="h-8 w-56 max-w-full animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
      <span className="sr-only">Memuat halaman…</span>
    </main>
  );
}
