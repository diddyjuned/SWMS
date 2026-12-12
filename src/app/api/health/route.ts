import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/**
 * Health check tanpa autentikasi untuk monitoring deployment.
 * Hanya mengembalikan status agregat — tanpa detail internal.
 */
export async function GET() {
  const timestamp = new Date().toISOString();
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { status: "ok", database: "ok", timestamp },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { status: "degraded", database: "error", timestamp },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
