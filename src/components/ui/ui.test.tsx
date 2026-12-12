import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import Button from "./Button";
import Badge from "./Badge";
import Tabs from "./Tabs";
import Dialog from "./Dialog";
import EmptyState from "./EmptyState";
import Pagination from "./Pagination";

describe("Button", () => {
  test("menampilkan loading dan menonaktifkan tombol", () => {
    render(<Button loading>Simpan</Button>);

    const button = screen.getByRole("button", { name: /Simpan/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  test("variant danger memakai token danger", () => {
    render(<Button variant="danger">Hapus</Button>);
    expect(
      screen.getByRole("button", { name: "Hapus" }).className,
    ).toContain("bg-danger");
  });
});

describe("Badge", () => {
  test("menampilkan teks status (tidak hanya warna)", () => {
    render(<Badge variant="success">Stok cukup</Badge>);
    expect(screen.getByText("Stok cukup")).toBeDefined();
  });
});

describe("Tabs", () => {
  test("berpindah tab saat diklik dan dengan keyboard", () => {
    render(
      <Tabs
        tabs={[
          { id: "a", label: "Tab A", content: <p>Konten A</p> },
          { id: "b", label: "Tab B", content: <p>Konten B</p> },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Tab B" }));
    expect(screen.getByText("Konten B")).toBeDefined();

    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowLeft" });
    expect(screen.getByText("Konten A")).toBeDefined();
  });
});

describe("Dialog", () => {
  test("dapat ditutup dengan Escape", () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title="Judul dialog">
        <p>Isi dialog</p>
      </Dialog>,
    );

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.getByRole("dialog", { name: "Judul dialog" })).toBeDefined();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("EmptyState", () => {
  test("menampilkan judul dan aksi", () => {
    render(
      <EmptyState
        title="Belum ada data"
        description="Coba lagi nanti"
        action={<button type="button">Muat ulang</button>}
      />,
    );

    expect(screen.getByText("Belum ada data")).toBeDefined();
    expect(screen.getByRole("button", { name: "Muat ulang" })).toBeDefined();
  });
});

describe("Pagination", () => {
  test("hanya satu halaman tidak dirender", () => {
    const { container } = render(
      <Pagination page={1} totalPages={1} hrefForPage={(n) => `?page=${n}`} />,
    );
    expect(container.firstChild).toBeNull();
  });

  test("menampilkan tautan halaman berikutnya", () => {
    render(
      <Pagination page={1} totalPages={3} hrefForPage={(n) => `?page=${n}`} />,
    );
    expect(screen.getByRole("link", { name: "Halaman 2" }).getAttribute("href")).toBe(
      "?page=2",
    );
    expect(
      screen.getByRole("link", { name: "Halaman berikutnya" }).getAttribute("href"),
    ).toBe("?page=2");
  });
});
