import { expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import Page from "./page";

test("halaman awal menampilkan judul SWMS Kapal", () => {
  render(<Page />);
  expect(
    screen.getByRole("heading", { level: 1, name: "SWMS Kapal" }),
  ).toBeDefined();
});
