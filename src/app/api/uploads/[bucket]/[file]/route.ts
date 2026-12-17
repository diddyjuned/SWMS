import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { localUploadRoot } from "@/lib/storage";

/**
 * Sajikan foto yang disimpan lokal saat development (tanpa Supabase
 * Storage): GET /api/uploads/<bucket>/<file>. Bucket yang diizinkan sama
 * dengan bucket Supabase; nama file divalidasi ketat (anti path traversal).
 * Di production route ini tidak terpakai karena foto tersimpan di Supabase
 * Storage dengan URL publiknya masing-masing.
 */
const ALLOWED_BUCKETS = new Set(["goods-receipts", "item-photos"]);
const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ bucket: string; file: string }> },
) {
  // Penyimpanan lokal hanya untuk development; production wajib Supabase
  // Storage (route ini tidak boleh menyajikan file filesystem di serverless).
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Tidak ditemukan." }, { status: 404 });
  }
  const { bucket, file } = await params;
  if (!ALLOWED_BUCKETS.has(bucket) || !/^[A-Za-z0-9._-]+$/.test(file)) {
    return NextResponse.json({ error: "Tidak ditemukan." }, { status: 404 });
  }
  const extension = path.extname(file).toLowerCase();
  const contentType = CONTENT_TYPES[extension];
  if (!contentType) {
    return NextResponse.json({ error: "Tidak ditemukan." }, { status: 404 });
  }

  const bucketDir = path.join(localUploadRoot(), bucket);
  const filePath = path.join(bucketDir, file);
  if (!filePath.startsWith(`${bucketDir}${path.sep}`)) {
    return NextResponse.json({ error: "Tidak ditemukan." }, { status: 404 });
  }

  try {
    const bytes = await readFile(filePath);
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "Tidak ditemukan." }, { status: 404 });
  }
}
