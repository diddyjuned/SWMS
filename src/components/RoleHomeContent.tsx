import type { ReactNode } from "react";
import Alert from "@/components/ui/Alert";
import { requireRole } from "@/lib/auth/dal";
import type { Role } from "@/lib/auth";

type RoleHomeContentProps = {
  role: Role;
  title: string;
  description: string;
  searchParams: Promise<{ akses?: string | string[] }>;
  children?: ReactNode;
};

export default async function RoleHomeContent({
  role,
  title,
  description,
  searchParams,
  children,
}: RoleHomeContentProps) {
  const user = await requireRole(role);
  const { akses } = await searchParams;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-6 py-10">
      {akses === "ditolak" ? (
        <Alert variant="warning">
          Akses ditolak: halaman tersebut bukan untuk role {user.role}.
        </Alert>
      ) : null}
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
        {title}
      </h1>
      <p className="text-slate-600 dark:text-slate-300">
        Masuk sebagai <strong>{user.nama}</strong> ({user.role})
        {user.kapal
          ? ` · ${user.kapal.kode} — ${user.kapal.nama}`
          : " · Semua Kapal (global)"}
        .
      </p>
      <p className="text-slate-600 dark:text-slate-300">{description}</p>
      {children}
    </main>
  );
}
