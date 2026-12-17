// Role pengguna SWMS Kapal.
export const ROLES = ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"] as const;

export type Role = (typeof ROLES)[number];

export const SESSION_COOKIE_NAME = "swms_session";

/** Halaman beranda milik role, misalnya PEMOHON -> /pemohon. */
export function roleHomePath(role: Role): string {
  return `/${role.toLowerCase()}`;
}
