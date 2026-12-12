import Link from "next/link";
import Button from "@/components/ui/Button";
import Input, { Field } from "@/components/ui/Input";
import Select from "@/components/ui/Select";

export interface ItemSearchProps {
  /** Endpoint form GET, misalnya "/barang". */
  action: string;
  query: string;
  locationId: string;
  locations: { id: string; kode: string; nama: string }[];
  resetHref: string;
}

export default function ItemSearch({
  action,
  query,
  locationId,
  locations,
  resetHref,
}: ItemSearchProps) {
  return (
    <form method="get" action={action} className="flex flex-col gap-3">
      <Field label="Cari barang" htmlFor="q">
        <Input
          id="q"
          name="q"
          type="search"
          maxLength={100}
          defaultValue={query}
          placeholder="Nama, kode, atau spesifikasi…"
        />
      </Field>
      <Field label="Filter lokasi" htmlFor="lokasi">
        <Select id="lokasi" name="lokasi" defaultValue={locationId}>
          <option value="">Semua lokasi</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.kode} — {location.nama}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex gap-3">
        <Button type="submit" className="flex-1">
          Cari
        </Button>
        <Link
          href={resetHref}
          className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 font-medium text-foreground hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-slate-800"
        >
          Atur ulang
        </Link>
      </div>
    </form>
  );
}
