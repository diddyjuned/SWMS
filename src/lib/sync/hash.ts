import { createHash } from "node:crypto";

/** JSON stringify stabil: urutan kunci objek tidak memengaruhi hasil. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return `{${keys
      .map(
        (key) =>
          `${JSON.stringify(key)}:${stableStringify(
            (value as Record<string, unknown>)[key],
          )}`,
      )
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function payloadHash(payload: Record<string, unknown>): string {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

/**
 * Hash identitas operasi yang mengikat operation_type + payload.
 * Baris registry lama (sebelum perbaikan ini) hanya memakai payloadHash —
 * pemeriksa menerima keduanya, tetapi tipe operasi yang berbeda pada UUID
 * yang sama selalu ditolak sebagai konflik.
 */
export function operationPayloadHash(
  operationType: string,
  payload: Record<string, unknown>,
): string {
  return payloadHash({ operation_type: operationType, payload });
}
