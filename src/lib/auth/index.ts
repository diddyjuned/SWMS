// Role pengguna SWMS Kapal. Implementasi login/sesi (bcrypt + session cookie)
// dibangun pada tahap autentikasi berikutnya.
export const ROLES = ["PEMINTA", "GUDANG", "APPROVER", "ADMIN"] as const;

export type Role = (typeof ROLES)[number];

export const SESSION_COOKIE_NAME = "swms_session";
