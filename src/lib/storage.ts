import { randomUUID } from "node:crypto";

const BUCKET = "goods-receipts";
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export class PhotoValidationError extends Error {}

function storageConfig(): { url: string; key: string } | null {
  const url =
    process.env.SUPABASE_STORAGE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return null;
  }
  return { url: url.replace(/\/$/, ""), key };
}

/**
 * Unggah foto surat dari data URL ke Supabase Storage (object storage).
 * Mengembalikan URL publik, atau warning bila storage belum tersedia/gagal
 * (operasi bisnis tetap dapat disimpan tanpa foto). Format data URL yang
 * tidak valid melempar PhotoValidationError.
 */
export async function uploadGoodsReceiptPhoto(
  dataUrl: string,
): Promise<{ url: string | null; warning: string | null }> {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([\s\S]+)$/.exec(
    dataUrl,
  );
  if (!match) {
    throw new PhotoValidationError(
      "Foto harus berformat JPG, PNG, atau WebP.",
    );
  }
  const mimeType = match[1];
  const extension = MIME_EXTENSIONS[mimeType];
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0) {
    throw new PhotoValidationError("Foto kosong.");
  }
  if (bytes.length > MAX_PHOTO_BYTES) {
    throw new PhotoValidationError("Ukuran foto melebihi 5 MB.");
  }

  const config = storageConfig();
  if (!config) {
    return {
      url: null,
      warning: "Penyimpanan foto belum dikonfigurasi di server.",
    };
  }

  const objectPath = `${randomUUID()}.${extension}`;
  try {
    const response = await fetch(
      `${config.url}/storage/v1/object/${BUCKET}/${objectPath}`,
      {
        method: "POST",
        headers: {
          apikey: config.key,
          Authorization: `Bearer ${config.key}`,
          "Content-Type": mimeType,
          "x-upsert": "false",
        },
        body: bytes,
      },
    );
    if (!response.ok) {
      return {
        url: null,
        warning: `Foto gagal diunggah ke penyimpanan (HTTP ${response.status}).`,
      };
    }
  } catch {
    return {
      url: null,
      warning: "Foto gagal diunggah karena koneksi penyimpanan terputus.",
    };
  }

  return {
    url: `${config.url}/storage/v1/object/public/${BUCKET}/${objectPath}`,
    warning: null,
  };
}
