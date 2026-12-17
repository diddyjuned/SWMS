import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  PhotoValidationError,
  localUploadRoot,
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

  test("tanpa Supabase (development lokal) foto disimpan ke folder uploads lokal", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("SUPABASE_STORAGE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "swms-uploads-"));
    vi.stubEnv("LOCAL_UPLOAD_DIR", tmpDir);

    try {
      const result = await uploadGoodsReceiptPhoto(
        `data:image/png;base64,${PNG_1X1_BASE64}`,
      );

      expect(result.warning).toBeNull();
      expect(result.url).toMatch(
        /^\/api\/uploads\/goods-receipts\/.+\.png$/,
      );
      const fileName = result.url?.split("/").pop() ?? "";
      const onDisk = await readFile(
        path.join(localUploadRoot(), "goods-receipts", fileName),
      );
      expect(onDisk.equals(Buffer.from(PNG_1X1_BASE64, "base64"))).toBe(true);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
