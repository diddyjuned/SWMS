import { Suspense } from "react";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import LocationForm from "@/components/LocationForm";
import LocationDeleteButton from "@/components/LocationDeleteButton";
import Alert from "@/components/ui/Alert";
import Badge from "@/components/ui/Badge";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";

type PageProps = {
  searchParams: Promise<{
    error?: string | string[];
    sukses?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali kode dan nama lokasi.",
  dipakai: "Lokasi tidak dapat dihapus karena masih dipakai barang. Pindahkan barangnya dulu.",
  "tidak-ditemukan": "Lokasi tidak ditemukan.",
};

const SUCCESS_MESSAGES: Record<string, string> = {
  ditambah: "Lokasi berhasil ditambahkan.",
  diubah: "Perubahan lokasi berhasil disimpan.",
  dihapus: "Lokasi berhasil dihapus.",
};

export default function LokasiPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat lokasi rak…
        </main>
      }
    >
      <LokasiContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LokasiContent({ searchParams }: PageProps) {
  const user = await requireRole("ADMIN", "GUDANG");
  const { error, sukses } = await searchParams;

  const kapalScope = user.kapalId ? { kapalId: user.kapalId } : {};
  const [locations, kapals] = await Promise.all([
    db.location.findMany({
      where: kapalScope,
      orderBy: { kode: "asc" },
      take: 500,
      select: {
        id: true,
        kode: true,
        nama: true,
        kapal: { select: { kode: true, nama: true } },
        _count: { select: { items: true } },
      },
    }),
    user.kapalId
      ? Promise.resolve([])
      : db.kapal.findMany({
          where: { aktif: true },
          orderBy: { kode: "asc" },
          select: { id: true, kode: true, nama: true },
        }),
  ]);

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;
  const successMessage =
    typeof sukses === "string" ? SUCCESS_MESSAGES[sukses] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Lokasi Rak / Bin
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Kelola penempatan rak gudang agar barang mudah ditemukan oleh kru.
        </p>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="h-fit lg:col-span-4">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">Tambah Lokasi</CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <LocationForm userId={user.id} kapals={kapals} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">
              Daftar Lokasi ({locations.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {locations.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={MapPin}
                  title="Belum ada lokasi rak"
                  description="Tambahkan lokasi rak/bin pertama menggunakan form di samping."
                />
              </div>
            ) : (
              <div className="divide-y divide-border">
                {locations.map((location) => (
                  <div
                    key={location.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-foreground">
                          {location.kode}
                        </span>
                        <span className="text-sm font-medium text-foreground">
                          {location.nama}
                        </span>
                        {!user.kapalId ? (
                          <Badge variant="outline">{location.kapal.kode}</Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-secondary dark:text-slate-400">
                        Dipakai {location._count.items} barang
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/lokasi/${location.id}/edit`}
                        className="inline-flex min-h-10 items-center rounded-lg border border-border bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Ubah
                      </Link>
                      <LocationDeleteButton
                        userId={user.id}
                        locationId={location.id}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
