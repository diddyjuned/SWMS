import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const RECEIPT_BUCKET = "goods-receipts";
const ITEM_PHOTO_BUCKET = "item-photos";
const RECEIPT_MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ITEM_MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export class PhotoValidationError extends Error {}

function hasExpectedImageSignature(
  bytes: Buffer,
  mimeType: string,
): boolean {
  if (mimeType === "image/png") {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return signature.every((byte, index) => bytes[index] === byte);
  }
  if (mimeType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      bytes.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

/**
 * Root penyimpanan lokal (development): folder `uploads/` di cwd proyek,
 * atau `LOCAL_UPLOAD_DIR` bila disetel di `.env` (relatif terhadap cwd atau
 * absolut). Hanya dipakai bila Supabase Storage tidak dikonfigurasi —
 * production/serverless wajib Supabase karena filesystem server tidak
 * persisten. File yang ditulis di sini disajikan route
 * `/api/uploads/[bucket]/[file]`.
 */
export function localUploadRoot(): string {
  const configured = process.env.LOCAL_UPLOAD_DIR?.trim();
  return configured
    ? path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured)
    : path.join(process.cwd(), "uploads");
}

async function uploadToLocalStorage(
  bytes: Buffer,
  bucket: string,
  extension: string,
): Promise<string> {
  const objectPath = `${randomUUID()}.${extension}`;
  const dir = path.join(localUploadRoot(), bucket);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(/*turbopackIgnore: true*/ dir, objectPath), bytes);
  return `/api/uploads/${bucket}/${objectPath}`;
}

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
 * Unggah foto surat dari data URL: ke Supabase Storage bila terkonfigurasi,
 * selain itu ke folder `uploads/` lokal (development). Mengembalikan URL
 * (publik Supabase atau `/api/uploads/...` lokal), atau warning bila gagal
 * (operasi bisnis tetap dapat disimpan tanpa foto). Format data URL yang
 * tidak valid melempar PhotoValidationError.
 */
export function uploadGoodsReceiptPhoto(
  dataUrl: string,
): Promise<{ url: string | null; warning: string | null }> {
  return uploadPhotoToStorage(dataUrl, {
    bucket: RECEIPT_BUCKET,
    maxBytes: RECEIPT_MAX_PHOTO_BYTES,
  });
}

/**
 * Unggah foto produk katalog dari data URL ke bucket `item-photos`.
 * Validasi dan perilaku gagal-soft identik dengan foto surat; batas ukuran
 * lebih kecil (2 MB) karena foto produk hanya tampil di kartu katalog.
 */
export function uploadItemPhoto(
  dataUrl: string,
): Promise<{ url: string | null; warning: string | null }> {
  return uploadPhotoToStorage(dataUrl, {
    bucket: ITEM_PHOTO_BUCKET,
    maxBytes: ITEM_MAX_PHOTO_BYTES,
  });
}

async function uploadPhotoToStorage(
  dataUrl: string,
  options: { bucket: string; maxBytes: number },
): Promise<{ url: string | null; warning: string | null }> {
  const { bucket, maxBytes } = options;
  const maxLabel = `${maxBytes / (1024 * 1024)} MB`;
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
  const base64 = match[2].replace(/\s/g, "");
  // Tolak sebelum decode besar: estimasi ukuran dari panjang base64.
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const estimatedBytes = Math.floor((base64.length * 3) / 4) - padding;
  if (estimatedBytes > maxBytes) {
    throw new PhotoValidationError(`Ukuran foto melebihi ${maxLabel}.`);
  }
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0) {
    throw new PhotoValidationError("Foto kosong.");
  }
  if (bytes.length > maxBytes) {
    throw new PhotoValidationError(`Ukuran foto melebihi ${maxLabel}.`);
  }
  if (!hasExpectedImageSignature(bytes, mimeType)) {
    throw new PhotoValidationError(
      "Isi foto tidak sesuai dengan format JPG/PNG/WebP yang dinyatakan.",
    );
  }

  const config = storageConfig();
  if (!config) {
    // Development lokal tanpa Supabase: simpan ke folder uploads/ lokal
    // dan sajikan lewat /api/uploads. Gagal tulis tetap soft (tanpa foto).
    try {
      const url = await uploadToLocalStorage(bytes, bucket, extension);
      return { url, warning: null };
    } catch {
      return {
        url: null,
        warning:
          "Foto gagal disimpan ke penyimpanan lokal server. Untuk production gunakan Supabase Storage.",
      };
    }
  }

  const objectPath = `${randomUUID()}.${extension}`;
  try {
    const response = await fetch(
      `${config.url}/storage/v1/object/${bucket}/${objectPath}`,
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
    url: `${config.url}/storage/v1/object/public/${bucket}/${objectPath}`,
    warning: null,
  };
}
