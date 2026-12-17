import Link from "next/link";

export interface RequestItemsTableRow {
  id: string;
  itemId: string | null;
  kode: string;
  nama: string;
  satuan: string;
  jumlahDiminta: number;
  jumlahDikeluarkan?: number;
}

interface RequestItemsTableProps {
  items: RequestItemsTableRow[];
  /** Stok Gudang Pusat per itemId (kolom "Stok tersedia" hanya untuk pusat). */
  stocks?: Map<string, number>;
  /** Stok di kapal pemesan per itemId (Fase 4: konteks approval). */
  shipStocks?: Map<string, number>;
  /** Bila true, kolom jumlah yang sudah dikeluarkan ditampilkan. */
  showIssued?: boolean;
  /** Tautan ke detail master barang hanya untuk ADMIN/GUDANG. */
  canOpenItemDetail?: boolean;
}

export default function RequestItemsTable({
  items,
  stocks,
  shipStocks,
  showIssued,
  canOpenItemDetail = false,
}: RequestItemsTableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
      <table className="w-full min-w-150 text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <th scope="col" className="px-4 py-2 font-medium">Barang</th>
            <th scope="col" className="px-4 py-2 font-medium">Diminta</th>
            {showIssued ? (
              <th scope="col" className="px-4 py-2 font-medium">Dikeluarkan</th>
            ) : null}
            {stocks ? (
              <>
                <th scope="col" className="px-4 py-2 font-medium">
                  {shipStocks ? "Stok Pusat" : "Stok tersedia"}
                </th>
                {shipStocks ? (
                  <th scope="col" className="px-4 py-2 font-medium">
                    Stok di Kapal Pemesan
                  </th>
                ) : null}
                <th scope="col" className="px-4 py-2 font-medium">Keterangan</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const stock = item.itemId ? stocks?.get(item.itemId) : undefined;
            const shipStock = item.itemId
              ? shipStocks?.get(item.itemId)
              : undefined;
            const kurang =
              stock !== undefined && stock < item.jumlahDiminta;
            return (
              <tr
                key={item.id}
                className="border-b border-slate-100 last:border-0 dark:border-slate-900"
              >
                <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                  {canOpenItemDetail && item.itemId ? (
                    <Link
                      href={`/barang/${item.itemId}`}
                      className="font-medium text-slate-900 hover:underline dark:text-slate-50"
                    >
                      {item.nama}
                    </Link>
                  ) : (
                    <span className="font-medium text-slate-900 dark:text-slate-50">
                      {item.nama}
                    </span>
                  )}
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {item.kode}
                    {item.itemId === null ? " · belum di katalog" : ""}
                  </span>
                </td>
                <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                  {item.jumlahDiminta} {item.satuan}
                </td>
                {showIssued ? (
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                    {item.jumlahDikeluarkan ?? 0} {item.satuan}
                  </td>
                ) : null}
                {stocks ? (
                  <>
                    <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                      {stock !== undefined ? `${stock} ${item.satuan}` : "—"}
                    </td>
                    {shipStocks ? (
                      <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                        {shipStock !== undefined
                          ? `${shipStock} ${item.satuan}`
                          : "—"}
                      </td>
                    ) : null}
                    <td className="px-4 py-2">
                      {kurang ? (
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-white">
                          {`Kurang ${item.jumlahDiminta - (stock ?? 0)}`}
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-300">
                          Cukup
                        </span>
                      )}
                    </td>
                  </>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
