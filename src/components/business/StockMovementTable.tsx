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
            <TableCell className="whitespace-nowrap">{movement.waktuLabel}</TableCell>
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
  );
}
