import { TriangleAlert } from "lucide-react";
import Badge from "@/components/ui/Badge";

export interface StockStatusBadgeProps {
  stock: number;
  stokMinimum: number;
}

/** Badge stok minimum: teks + ikon, tidak hanya warna. */
export default function StockStatusBadge({
  stock,
  stokMinimum,
}: StockStatusBadgeProps) {
  if (stock < stokMinimum) {
    return (
      <Badge
        variant="danger"
        icon={<TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        {`Di bawah stok minimum (kurang ${stokMinimum - stock})`}
      </Badge>
    );
  }
  return <Badge variant="success">Stok cukup</Badge>;
}
