import { afterEach, describe, expect, test, vi } from "vitest";
import {
  PhotoValidationError,
  uploadGoodsReceiptPhoto,
  uploadItemPhoto,
} from "./storage";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAAASUVORK5CYII=";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("uploadGoodsReceiptPhoto validation", () => {
  test("menolak isi yang tidak sesuai format PNG yang dinyatakan", async () => {
    const fakePng = Buffer.from("ini bukan png sama sekali").toString(
      "base64",
    );

    await expect(
      uploadGoodsReceiptPhoto(`data:image/png;base64,${fakePng}`),
    ).rejects.toBeInstanceOf(PhotoValidationError);
  });

  test("menolak data URL bukan gambar", async () => {
    await expect(
      uploadGoodsReceiptPhoto("data:text/plain;base64,aGVsbG8="),
    ).rejects.toBeInstanceOf(PhotoValidationError);
  });

  test("PNG valid diunggah ke Supabase Storage dan URL publik dikembalikan", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://contoh.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "kunci-uji");
    const fetchMock = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadGoodsReceiptPhoto(
      `data:image/png;base64,${PNG_1X1_BASE64}`,
    );

    expect(result.warning).toBeNull();
    expect(result.url).toMatch(
      /^https:\/\/contoh\.supabase\.co\/storage\/v1\/object\/public\/goods-receipts\/.+\.png$/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("foto produk diunggah ke bucket item-photos", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://contoh.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "kunci-uji");
    const fetchMock = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadItemPhoto(
      `data:image/png;base64,${PNG_1X1_BASE64}`,
    );

    expect(result.warning).toBeNull();
    expect(result.url).toMatch(
      /^https:\/\/contoh\.supabase\.co\/storage\/v1\/object\/public\/item-photos\/.+\.png$/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain(
      "/storage/v1/object/item-photos/",
    );
  });

  test("foto produk menolak isi non-gambar dan >2 MB sebelum decode", async () => {
    const fakePng = Buffer.from("ini bukan png sama sekali").toString(
      "base64",
    );
    await expect(
      uploadItemPhoto(`data:image/png;base64,${fakePng}`),
    ).rejects.toBeInstanceOf(PhotoValidationError);

    const tooBig = Buffer.alloc(2 * 1024 * 1024 + 1, 1).toString("base64");
    await expect(
      uploadItemPhoto(`data:image/png;base64,${tooBig}`),
    ).rejects.toThrow(/2 MB/);
  });

  test("tanpa konfigurasi storage mengembalikan warning, bukan throw", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");

    const result = await uploadGoodsReceiptPhoto(
      `data:image/png;base64,${PNG_1X1_BASE64}`,
    );

    expect(result.url).toBeNull();
    expect(result.warning).toContain("belum dikonfigurasi");
  });
});
