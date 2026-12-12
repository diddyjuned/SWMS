// Role pengguna SWMS Kapal.
export const ROLES = ["PEMINTA", "GUDANG", "APPROVER", "ADMIN"] as const;

export type Role = (typeof ROLES)[number];

export const SESSION_COOKIE_NAME = "swms_session";

/** Halaman beranda milik role, misalnya PEMINTA -> /peminta. */
export function roleHomePath(role: Role): string {
  return `/${role.toLowerCase()}`;
}
