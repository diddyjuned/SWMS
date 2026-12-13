import type { ReactNode } from "react";
import Link from "next/link";
import { LayoutDashboard, Ship } from "lucide-react";
import Alert from "@/components/ui/Alert";
import Badge from "@/components/ui/Badge";
import Card, { CardContent } from "@/components/ui/Card";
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
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      {akses === "ditolak" ? (
        <Alert variant="warning">
          Akses ditolak: halaman tersebut bukan untuk role {user.role}.
        </Alert>
      ) : null}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">
                <Ship className="h-3 w-3" aria-hidden="true" />
                {user.kapal
                  ? `${user.kapal.kode} — ${user.kapal.nama}`
                  : "Semua Kapal (Global)"}
              </Badge>
              <Badge variant="outline">{user.role}</Badge>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {title}
            </h1>
            <p className="text-sm text-secondary dark:text-slate-400">
              Masuk sebagai <strong className="text-foreground">{user.nama}</strong> · {description}
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            Buka Dashboard
          </Link>
        </CardContent>
      </Card>

      {children ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {children}
        </div>
      ) : null}
    </main>
  );
}
