import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import VesselInitialStockForm from "./VesselInitialStockForm";

const refresh = vi.hoisted(() => vi.fn());
const enqueueOperation = vi.hoisted(() => vi.fn());
const syncNow = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/offline/sync", () => ({
  enqueueOperation,
  syncNow,
}));

const items = [
  {
    id: "item-1",
    kode: "BRG-0001",
    nama: "Filter BBM",
    spesifikasi: "Racor 500",
    satuan: "pcs",
  },
  {
    id: "item-2",
    kode: "BRG-0002",
    nama: "Flow Control 1/2",
    spesifikasi: null,
    satuan: "pcs",
  },
];

function summary(overrides: Record<string, unknown> = {}) {
  return {
    synced: 0,
    failed: 0,
    conflict: 0,
    authRequired: false,
    skipped: false,
    ...overrides,
  };
}

afterEach(cleanup);

beforeEach(() => {
  refresh.mockReset();
  enqueueOperation.mockReset();
  syncNow.mockReset();
  enqueueOperation.mockResolvedValue({});
});

describe("VesselInitialStockForm", () => {
  test("form tidak tampil di awal; tombol membuka dialog dan Escape menutupnya", () => {
    render(<VesselInitialStockForm userId="user-1" items={items} />);

    expect(screen.queryByRole("dialog")).toBeNull();
    const trigger = screen.getByRole("button", { name: /Input Stok Awal/i });
    fireEvent.click(trigger);

    expect(
      screen.getByRole("dialog", { name: "Input Stok Awal Kapal" }),
    ).toBeDefined();
    expect(screen.getByText("Filter BBM")).toBeDefined();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });

  test("offline: operasi masuk outbox, dialog tetap terbuka dengan pesan", async () => {
    syncNow.mockResolvedValue(summary({ skipped: true }));
    render(<VesselInitialStockForm userId="user-1" items={items} />);

    fireEvent.click(screen.getByRole("button", { name: /Input Stok Awal/i }));
    fireEvent.change(screen.getByLabelText("Jumlah awal Filter BBM"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Catat Stok Awal/i }));

    await waitFor(() => expect(enqueueOperation).toHaveBeenCalledTimes(1));
    expect(enqueueOperation).toHaveBeenCalledWith("user-1", {
      operationType: "VESSEL_STOCK_INITIAL",
      payload: { items: [{ item_id: "item-1", jumlah: 3 }] },
    });
    expect(syncNow).toHaveBeenCalledWith("user-1");

    expect(
      await screen.findByText(/Tersimpan di perangkat dan akan dikirim/i),
    ).toBeDefined();
    expect(screen.getByRole("dialog")).toBeDefined();
    // Pilihan dikosongkan supaya tidak terkirim ganda.
    expect(
      (
        screen.getByRole("button", {
          name: /Catat Stok Awal/i,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("sukses: dialog tertutup, data di-refresh, dan item terkirim benar", async () => {
    syncNow.mockResolvedValue(summary({ synced: 1 }));
    render(<VesselInitialStockForm userId="user-1" items={items} />);

    fireEvent.click(screen.getByRole("button", { name: /Input Stok Awal/i }));
    fireEvent.change(screen.getByLabelText("Jumlah awal Flow Control 1/2"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Catat Stok Awal/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(enqueueOperation).toHaveBeenCalledWith("user-1", {
      operationType: "VESSEL_STOCK_INITIAL",
      payload: { items: [{ item_id: "item-2", jumlah: 5 }] },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });

  test("tidak merender tombol bila tidak ada barang eligible", () => {
    const { container } = render(
      <VesselInitialStockForm userId="user-1" items={[]} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
