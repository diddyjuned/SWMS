import { createItemAction, updateItemAction } from "@/app/barang/actions";

export interface ItemFormValues {
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
  kategori: string | null;
  stokMinimum: number;
  locationId: string | null;
}

interface ItemFormProps {
  locations: { id: string; kode: string; nama: string }[];
  /** Bila diisi, form beroperasi sebagai edit untuk barang tersebut. */
  itemId?: string;
  values?: ItemFormValues;
}

export const inputClass =
  "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50";

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function ItemForm({
  locations,
  itemId,
  values,
}: ItemFormProps) {
  const isEdit = Boolean(itemId);

  return (
    <form
      action={isEdit ? updateItemAction : createItemAction}
      className="flex flex-col gap-4"
    >
      {isEdit ? <input type="hidden" name="id" value={itemId} /> : null}

      <div>
        <label htmlFor="kode" className={labelClass}>
          Kode barang
        </label>
        <input
          id="kode"
          name="kode"
          type="text"
          defaultValue={values?.kode ?? ""}
          placeholder="Kosongkan untuk BRG-0001 otomatis"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="nama" className={labelClass}>
          Nama barang
        </label>
        <input
          id="nama"
          name="nama"
          type="text"
          required
          minLength={2}
          defaultValue={values?.nama ?? ""}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="spesifikasi" className={labelClass}>
          Spesifikasi
        </label>
        <input
          id="spesifikasi"
          name="spesifikasi"
          type="text"
          defaultValue={values?.spesifikasi ?? ""}
          className={inputClass}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="satuan" className={labelClass}>
            Satuan
          </label>
          <input
            id="satuan"
            name="satuan"
            type="text"
            required
            defaultValue={values?.satuan ?? "pcs"}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="stokMinimum" className={labelClass}>
            Stok minimum
          </label>
          <input
            id="stokMinimum"
            name="stokMinimum"
            type="number"
            required
            min={0}
            step={1}
            defaultValue={values?.stokMinimum ?? 0}
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor="kategori" className={labelClass}>
          Kategori
        </label>
        <input
          id="kategori"
          name="kategori"
          type="text"
          defaultValue={values?.kategori ?? ""}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="locationId" className={labelClass}>
          Lokasi rak
        </label>
        <select
          id="locationId"
          name="locationId"
          defaultValue={values?.locationId ?? ""}
          className={inputClass}
        >
          <option value="">Tanpa lokasi</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.kode} — {location.nama}
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
      >
        {isEdit ? "Simpan Perubahan" : "Tambah Barang"}
      </button>
    </form>
  );
}
