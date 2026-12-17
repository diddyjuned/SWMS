import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import EmptyState from "@/components/ui/EmptyState";

export interface StockMovementRow {
  id: string;
  waktuLabel: string;
  tipeLabel: string;
  jumlahLabel: string;
  refLabel: string;
  userLabel: string;
  itemLabel?: string;
}

export interface StockMovementTableProps {
  movements: StockMovementRow[];
  emptyTitle?: string;
}

export default function StockMovementTable({
  movements,
  emptyTitle = "Belum ada mutasi stok.",
}: StockMovementTableProps) {
  if (movements.length === 0) {
    return <EmptyState title={emptyTitle} />;
  }

  const showItemColumn = movements.some((movement) => movement.itemLabel);

  return (
    <>
      {/* Mobile: kartu mutasi tanpa scroll horizontal */}
      <ul className="flex flex-col gap-2 md:hidden">
        {movements.map((movement) => (
          <li
            key={movement.id}
            className="rounded-xl border border-border bg-surface p-3.5 shadow-card"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-sm font-semibold break-words text-foreground">
                {movement.tipeLabel}
              </span>
              <span className="shrink-0 text-sm font-semibold whitespace-nowrap text-foreground">
                {movement.jumlahLabel}
              </span>
            </div>
            {movement.itemLabel ? (
              <p className="mt-1 text-sm break-words text-foreground">
                {movement.itemLabel}
              </p>
            ) : null}
            <p className="mt-1 text-xs text-secondary dark:text-slate-400">
              {movement.waktuLabel} · {movement.userLabel}
            </p>
            <p className="text-xs break-words text-secondary dark:text-slate-400">
              Ref: {movement.refLabel}
            </p>
          </li>
        ))}
      </ul>

      {/* Tablet/desktop: tabel */}
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Waktu</TableHead>
              {showItemColumn ? <TableHead>Barang</TableHead> : null}
              <TableHead>Tipe</TableHead>
              <TableHead>Jumlah</TableHead>
              <TableHead>Referensi</TableHead>
              <TableHead>Oleh</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {movements.map((movement) => (
              <TableRow key={movement.id}>
                <TableCell className="whitespace-nowrap">
                  {movement.waktuLabel}
                </TableCell>
                {showItemColumn ? (
                  <TableCell>{movement.itemLabel ?? "-"}</TableCell>
                ) : null}
                <TableCell>{movement.tipeLabel}</TableCell>
                <TableCell className="font-semibold whitespace-nowrap text-foreground">
                  {movement.jumlahLabel}
                </TableCell>
                <TableCell>{movement.refLabel}</TableCell>
                <TableCell>{movement.userLabel}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
