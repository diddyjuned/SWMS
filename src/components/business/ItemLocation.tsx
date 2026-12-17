import { MapPin } from "lucide-react";

export interface ItemLocationProps {
  location: { kode: string; nama: string } | null;
  prefix?: string;
}

export default function ItemLocation({
  location,
  prefix = "Rak Gudang Pusat:",
}: ItemLocationProps) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <MapPin className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
      <span>
        {prefix}{" "}
        <strong>
          {location ? `${location.kode} (${location.nama})` : "Tanpa lokasi"}
        </strong>
      </span>
    </span>
  );
}
