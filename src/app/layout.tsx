import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SerwistProvider } from "@serwist/turbopack/react";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/auth/dal";
import { db, withDbRetry } from "@/lib/db";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Layout root membaca sesi (cookies + DB) untuk memilih shell per pengguna,
// jadi segmen layout ini memang tidak bisa tampil instant — navigasi boleh
// memblokir di layout (dok. Next 16: pola "auth di layout"). Halaman di
// bawahnya tetap divalidasi instant-navigation masing-masing.
export const instant = false;

export const metadata: Metadata = {
  applicationName: "SWMS Kapal",
  title: "SWMS Kapal",
  description:
    "Smart Warehouse Management System untuk kapal eksplorasi.",
};

async function ShellLoader({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <AppShell user={null} unreadCount={0}>
        {children}
      </AppShell>
    );
  }

  const unreadCount = await withDbRetry(
    () =>
      db.notification.count({
        where: { userId: user.id, dibaca: false },
      }),
    "unreadCount",
  );

  return (
    <AppShell
      user={{
        id: user.id,
        nama: user.nama,
        username: user.username,
        role: user.role,
        isKoordinator: user.isKoordinator,
        kapalId: user.kapalId,
        kapalLabel: user.kapal
          ? `${user.kapal.kode} — ${user.kapal.nama}`
          : "Semua Kapal",
      }}
      unreadCount={unreadCount}
    >
      {children}
    </AppShell>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background">
        <SerwistProvider swUrl="/serwist/sw.js">
          <Suspense
            fallback={
              <div className="bg-primary px-4 py-3 font-bold text-primary-foreground">
                SWMS Kapal
              </div>
            }
          >
            <ShellLoader>{children}</ShellLoader>
          </Suspense>
        </SerwistProvider>
      </body>
    </html>
  );
}
