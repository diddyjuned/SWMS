import { Suspense } from "react";
import { Wrench } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getKapalStockList } from "@/lib/stock";
import { BorrowToolForm, ReturnToolButton } from "@/components/ToolLoanActions";
import Badge from "@/components/ui/Badge";
import Card, { CardContent } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";

export default function PeminjamanToolsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat peminjaman tools…
        </main>
      }
    >
      <PeminjamanToolsContent />
    </Suspense>
  );
}

async function PeminjamanToolsContent() {
  const user = await requireRole("PEMOHON");
  const kapalId = user.kapalId ?? "";

  const [loans, stockList] = await Promise.all([
    db.toolLoan.findMany({
      where: { kapalId },
      orderBy: [{ tanggalKembali: { sort: "asc", nulls: "first" } }, { tanggalPinjam: "desc" }],
      take: 100,
      select: {
        id: true,
        dipinjamOleh: true,
        keperluan: true,
        tanggalPinjam: true,
        tanggalKembali: true,
        item: { select: { kode: true, nama: true } },
      },
    }),
    kapalId ? getKapalStockList(kapalId) : Promise.resolve([]),
  ]);

  const activeByItem = new Map<string, number>();
  const activeCounts = await db.toolLoan.groupBy({
    by: ["itemId"],
    where: { kapalId, tanggalKembali: null },
    _count: { _all: true },
  });
  for (const row of activeCounts) {
    activeByItem.set(row.itemId, row._count._all);
  }

  const borrowableItems = stockList
    .filter((row) => row.stock - (activeByItem.get(row.itemId) ?? 0) > 0)
    .map((row) => ({
      id: row.itemId,
      label: `${row.kode} — ${row.nama} (tersedia ${row.stock - (activeByItem.get(row.itemId) ?? 0)} ${row.satuan})`,
    }));

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Peminjaman Tools
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Catat tool yang dipinjam dan dikembalikan di kapal ini. Peminjaman
            tidak mengurangi stok ledger — hanya tercatat siapa memegangnya.
          </p>
        </div>
        <BorrowToolForm userId={user.id} items={borrowableItems} />
      </div>

      {loans.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Wrench}
              title="Belum ada peminjaman tools"
              description="Tools yang dipinjam kru akan tercatat di sini sampai dikembalikan."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile: kartu supaya tombol Kembalikan tidak terdorong keluar layar */}
          <ul className="flex flex-col gap-3 sm:hidden">
            {loans.map((loan) => {
              const returned = Boolean(loan.tanggalKembali);
              return (
                <li
                  key={loan.id}
                  className="rounded-xl border border-border bg-surface p-4 shadow-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold break-words text-foreground">
                        {loan.item.nama}
                      </p>
                      <p className="font-mono text-xs text-secondary dark:text-slate-400">
                        {loan.item.kode}
                      </p>
                    </div>
                    {returned ? (
                      <Badge variant="success" className="shrink-0">
                        Dikembalikan
                      </Badge>
                    ) : (
                      <Badge variant="warning" className="shrink-0">
                        Dipinjam
                      </Badge>
                    )}
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                    <div>
                      <dt className="text-secondary dark:text-slate-400">
                        Peminjam
                      </dt>
                      <dd className="font-medium break-words text-foreground">
                        {loan.dipinjamOleh}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-secondary dark:text-slate-400">
                        Tanggal pinjam
                      </dt>
                      <dd className="font-medium tabular-nums text-foreground">
                        {loan.tanggalPinjam.toISOString().slice(0, 10)}
                      </dd>
                    </div>
                    {returned ? (
                      <div className="col-span-2">
                        <dt className="text-secondary dark:text-slate-400">
                          Tanggal kembali
                        </dt>
                        <dd className="font-medium tabular-nums text-foreground">
                          {loan.tanggalKembali?.toISOString().slice(0, 10)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                  {loan.keperluan ? (
                    <p className="mt-2 text-xs break-words text-secondary dark:text-slate-400">
                      Keperluan: {loan.keperluan}
                    </p>
                  ) : null}
                  {!returned ? (
                    <div className="mt-3">
                      <ReturnToolButton
                        userId={user.id}
                        loanId={loan.id}
                        itemLabel={loan.item.kode}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {/* Tablet/desktop: tabel */}
          <div className="hidden sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tool</TableHead>
                  <TableHead>Peminjam</TableHead>
                  <TableHead>Sejak</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loans.map((loan) => {
                  const returned = Boolean(loan.tanggalKembali);
                  return (
                    <TableRow key={loan.id}>
                      <TableCell>
                        <span className="font-semibold text-foreground">
                          {loan.item.nama}
                        </span>
                        <span className="block font-mono text-xs text-secondary dark:text-slate-400">
                          {loan.item.kode}
                        </span>
                        {loan.keperluan ? (
                          <span className="block text-xs break-words text-secondary dark:text-slate-400">
                            {loan.keperluan}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-sm text-foreground">
                        {loan.dipinjamOleh}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-secondary dark:text-slate-400">
                        {loan.tanggalPinjam.toISOString().slice(0, 10)}
                      </TableCell>
                      <TableCell>
                        {returned ? (
                          <Badge variant="success">
                            Dikembalikan{" "}
                            {loan.tanggalKembali?.toISOString().slice(0, 10)}
                          </Badge>
                        ) : (
                          <Badge variant="warning">Sedang dipinjam</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {!returned ? (
                          <ReturnToolButton
                            userId={user.id}
                            loanId={loan.id}
                            itemLabel={loan.item.kode}
                          />
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </main>
  );
}
