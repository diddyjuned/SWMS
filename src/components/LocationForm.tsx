import {
  createLocationAction,
  updateLocationAction,
} from "@/app/lokasi/actions";
import { inputClass } from "./ItemForm";

interface LocationFormProps {
  locationId?: string;
  values?: { kode: string; nama: string };
}

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function LocationForm({
  locationId,
  values,
}: LocationFormProps) {
  const isEdit = Boolean(locationId);

  return (
    <form
      action={isEdit ? updateLocationAction : createLocationAction}
      className="flex flex-col gap-4"
    >
      {isEdit ? <input type="hidden" name="id" value={locationId} /> : null}
      <div>
        <label htmlFor="kode" className={labelClass}>
          Kode rak/bin
        </label>
        <input
          id="kode"
          name="kode"
          type="text"
          required
          maxLength={20}
          defaultValue={values?.kode ?? ""}
          placeholder="Contoh: RAK-A01"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="nama" className={labelClass}>
          Nama lokasi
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
      <button
        type="submit"
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
      >
        {isEdit ? "Simpan Perubahan" : "Tambah Lokasi"}
      </button>
    </form>
  );
}
