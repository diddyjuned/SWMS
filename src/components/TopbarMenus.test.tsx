import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import TopbarMenus from "./TopbarMenus";

const enqueueOperation = vi.hoisted(() => vi.fn());
const syncNow = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => "/stok-kapal",
}));

vi.mock("@/offline/sync", () => ({
  enqueueOperation,
  syncNow,
}));

vi.mock("@/lib/auth/actions", () => ({
  logoutAction: vi.fn(),
}));

vi.mock("./SyncStatusBar", () => ({
  default: () => <span>Online</span>,
}));

const baseProps = {
  userId: "user-1",
  userName: "Koordinator Kapal A",
  username: "kapal-a",
  roleLabel: "Pemohon",
  kapalLabel: "KPL-A — Kapal A",
  initials: "KA",
  unreadCount: 1,
  notifications: [
    {
      id: "notif-1",
      pesan: "Order baru menunggu pengecekan gudang.",
      dibaca: false,
      waktuLabel: "17 Des 13.00",
    },
    {
      id: "notif-2",
      pesan: "Notifikasi lama sudah dibaca.",
      dibaca: true,
      waktuLabel: "16 Des 09.00",
    },
  ],
};

afterEach(cleanup);

beforeEach(() => {
  enqueueOperation.mockReset();
  syncNow.mockReset();
  enqueueOperation.mockResolvedValue({});
  syncNow.mockResolvedValue({});
});

describe("TopbarMenus", () => {
  test("ikon lonceng membuka panel notifikasi mengambang, bukan pindah halaman", () => {
    render(<TopbarMenus {...baseProps} />);

    const bell = screen.getByRole("button", {
      name: /Notifikasi, 1 belum dibaca/i,
    });
    expect(bell.tagName).toBe("BUTTON");
    expect(bell.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(bell);

    expect(bell.getAttribute("aria-expanded")).toBe("true");
    const panel = screen.getByRole("dialog", {
      name: "Notifikasi terbaru",
    });
    expect(panel.textContent).toContain("Order baru menunggu pengecekan gudang.");
    expect(
      screen.getByRole("link", { name: /Lihat semua notifikasi/i }).getAttribute(
        "href",
      ),
    ).toBe("/notifikasi");
  });

  test("menandai notifikasi dibaca memperbarui badge dan enqueues outbox", async () => {
    render(<TopbarMenus {...baseProps} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Notifikasi, 1 belum dibaca/i }),
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /Tandai dibaca: Order baru menunggu pengecekan gudang\./i,
      }),
    );

    await waitFor(() => {
      expect(enqueueOperation).toHaveBeenCalledWith("user-1", {
        operationType: "NOTIFICATION_MARK_READ",
        payload: { notification_id: "notif-1" },
      });
    });
    expect(screen.queryByText(/Belum dibaca/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Notifikasi" }).getAttribute(
        "aria-label",
      ),
    ).toBe("Notifikasi");
  });

  test("menu akun mengambang berisi tautan akun dan tombol keluar, tutup dengan Escape", () => {
    render(<TopbarMenus {...baseProps} />);

    const account = screen.getByRole("button", { name: "Menu akun" });
    fireEvent.click(account);

    expect(account.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("menu", { name: "Menu akun" })).toBeDefined();
    expect(
      screen.getByRole("menuitem", { name: /Ganti Kata Sandi/i }).getAttribute(
        "href",
      ),
    ).toBe("/akun/ganti-sandi");
    expect(screen.getByRole("menuitem", { name: /Keluar/i })).toBeDefined();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Menu akun" })).toBeNull();
    expect(document.activeElement).toBe(account);
  });

  test("klik di luar panel menutup menu yang terbuka", () => {
    render(
      <div>
        <button type="button">Luar</button>
        <TopbarMenus {...baseProps} />
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Menu akun" }));
    expect(screen.getByRole("menu", { name: "Menu akun" })).toBeDefined();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Luar" }));
    expect(screen.queryByRole("menu", { name: "Menu akun" })).toBeNull();
  });
});
