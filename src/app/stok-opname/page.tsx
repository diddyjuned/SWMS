import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Prisma, StocktakeStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/dal";
import Badge, { type BadgeVariant } from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";

type PageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

const STATUS_VARIANTS: Record<StocktakeStatus, BadgeVariant> = {
  DRAFT: "secondary",
  COUNTING: "info",
  SUBMITTED: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  POSTED: "primary",
  CANCELLED: "secondary",
};

export default function StokOpnamePage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <StokOpnameContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function StokOpnameContent({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  const { error } = await searchParams;

  const kapalScope = user.kapalId ? { kapalId: user.kapalId } : {};
  const where: Prisma.StocktakeSessionWhereInput =
    user.role === "GUDANG"
      ? { createdBy: user.id, ...kapalScope }
      : user.role === "APPROVER"
        ? {
            status: { in: ["SUBMITTED", "APPROVED", "REJECTED", "POSTED"] },
            ...kapalScope,
          }
        : { ...kapalScope };

  const sessions = await db.stocktakeSession.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      nomor: true,
      status: true,
      createdAt: true,
      location: { select: { kode: true, nama: true } },
      creator: { select: { nama: true, username: true } },
      items: {
        select: { countedQty: true, difference: true, needsRecount: true },
      },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            Stok Opname
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Hitung fisik barang dan rekonsiliasi dengan stok sistem.
          </p>
        </div>
        {user.role === "GUDANG" ? (
          <Link href="/stok-opname/tambah" className="ml-auto">
            <Button size="lg">Buat Sesi</Button>
          </Link>
        ) : null}
      </div>

      {error === "tidak-ditemukan" ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          Sesi stok opname tidak ditemukan atau tidak dapat diakses akun ini.
        </p>
      ) : null}

      {sessions.length === 0 ? (
        <EmptyState
          title="Belum ada sesi stok opname"
          description={
            user.role === "GUDANG"
              ? "Buat sesi baru untuk mulai menghitung barang di rak."
              : "Belum ada sesi yang menunggu atau sudah diputuskan."
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {sessions.map((session) => {
            const countedCount = session.items.filter(
              (item) => item.countedQty !== null,
            ).length;
            const recountCount = session.items.filter(
              (item) => item.needsRecount,
            ).length;
            return (
              <li
                key={session.id}
                className="rounded-xl border border-border bg-surface px-4 py-3 shadow-card"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/stok-opname/${session.id}`}
                    className="font-semibold text-foreground hover:underline"
                  >
                    {session.nomor}
                  </Link>
                  <Badge variant={STATUS_VARIANTS[session.status]}>
                    {session.status}
                  </Badge>
                  {recountCount > 0 ? (
                    <Badge variant="purple">
                      {`${recountCount} perlu hitung ulang`}
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-secondary dark:text-slate-400">
                  {session.createdAt.toISOString().slice(0, 10)} · oleh{" "}
                  {session.creator.nama} ({session.creator.username}) ·{" "}
                  {session.location
                    ? `${session.location.kode} (${session.location.nama})`
                    : "Seluruh lokasi"}
                </p>
                <p className="mt-1 text-sm text-secondary dark:text-slate-300">
                  Terhitung {countedCount} dari {session.items.length} barang
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
