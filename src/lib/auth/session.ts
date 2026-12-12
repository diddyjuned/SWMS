import { createHmac, timingSafeEqual } from "node:crypto";
import { ROLES, type Role } from "./index";

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 hari

export interface SessionPayload {
  userId: string;
  role: Role;
  /** Detik sejak epoch. */
  expiresAt: number;
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret) {
    return secret;
  }
  if (process.env.NODE_ENV !== "production") {
    return "swms-kapal-dev-only-session-secret";
  }
  throw new Error("SESSION_SECRET belum diatur.");
}

function sign(encodedPayload: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
}

/** Membuat token sesi stateless bertanda tangan HMAC (payload minimal: userId, role, exp). */
export function createSessionToken(
  user: { userId: string; role: Role },
  expiresInSeconds: number = SESSION_MAX_AGE_SECONDS,
): string {
  const payload = {
    sub: user.userId,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    "base64url",
  );
  return `${encodedPayload}.${sign(encodedPayload)}`;
}

/** Memverifikasi signature dan masa berlaku token. Mengembalikan null bila tidak valid. */
export function verifySessionToken(
  token: string | undefined,
): SessionPayload | null {
  if (!token) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, signature] = parts;

  const expected = sign(encodedPayload);
  const givenBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    givenBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(givenBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as { sub?: unknown; role?: unknown; exp?: unknown };

    if (
      typeof payload.sub !== "string" ||
      typeof payload.role !== "string" ||
      !(ROLES as readonly string[]).includes(payload.role) ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return {
      userId: payload.sub,
      role: payload.role as Role,
      expiresAt: payload.exp,
    };
  } catch {
    return null;
  }
}
