import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Bell } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/dal";
import {
  MarkAllReadButton,
  MarkReadButton,
} from "@/components/NotificationActions";
import Badge from "@/components/ui/Badge";
import Card, { CardContent } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";

export default function NotifikasiPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat notifikasi…
        </main>
      }
    >
      <NotifikasiContent />
    </Suspense>
  );
}

async function NotifikasiContent() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const notifications = await db.notification.findMany({
    where: { userId: user.id },
    orderBy: { waktu: "desc" },
    take: 50,
  });
  const unreadCount = notifications.filter((n) => !n.dibaca).length;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            Notifikasi
            {unreadCount > 0 ? (
              <Badge variant="danger">{unreadCount} baru</Badge>
            ) : null}
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Pemberitahuan status permintaan, pengadaan, dan peringatan stok minimum.
          </p>
        </div>
        {unreadCount > 0 ? <MarkAllReadButton userId={user.id} /> : null}
      </div>

      {notifications.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Bell}
              title="Belum ada notifikasi"
              description="Aktivitas penting terkait kapal dan akun Anda akan muncul di sini."
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`flex flex-col gap-2.5 px-4 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5 ${
                    notification.dibaca
                      ? "bg-surface"
                      : "bg-teal-50/50 dark:bg-teal-950/30"
                  }`}
                >
                  <div className="min-w-0 sm:flex-1">
                    <p
                      className={`text-sm break-words ${
                        notification.dibaca
                          ? "text-secondary dark:text-slate-300"
                          : "font-medium text-foreground"
                      }`}
                    >
                      {notification.pesan}
                    </p>
                    <p className="mt-1 text-xs text-secondary dark:text-slate-400">
                      {notification.waktu.toISOString().slice(0, 16).replace("T", " ")}
                      {notification.dibaca ? "" : " · Belum dibaca"}
                    </p>
                  </div>
                  {!notification.dibaca ? (
                    <MarkReadButton
                      userId={user.id}
                      notificationId={notification.id}
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
