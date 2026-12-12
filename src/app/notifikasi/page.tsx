import { Suspense } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/dal";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "./actions";

export default function NotifikasiPage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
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
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Notifikasi
        </h1>
        {unreadCount > 0 ? (
          <form action={markAllNotificationsReadAction}>
            <button
              type="submit"
              className="min-h-11 rounded-lg border border-slate-300 px-4 font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100"
            >
              Tandai semua dibaca
            </button>
          </form>
        ) : null}
      </div>

      {notifications.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada notifikasi.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {notifications.map((notification) => (
            <li
              key={notification.id}
              className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${
                notification.dibaca
                  ? "border-slate-200 dark:border-slate-800"
                  : "border-slate-900 bg-slate-50 dark:border-slate-100 dark:bg-slate-900"
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-slate-800 dark:text-slate-100">
                  {notification.pesan}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {notification.waktu.toISOString().slice(0, 16).replace("T", " ")}
                  {notification.dibaca ? "" : " · Belum dibaca"}
                </p>
              </div>
              {!notification.dibaca ? (
                <form action={markNotificationReadAction}>
                  <input type="hidden" name="id" value={notification.id} />
                  <button
                    type="submit"
                    className="min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                  >
                    Tandai dibaca
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
