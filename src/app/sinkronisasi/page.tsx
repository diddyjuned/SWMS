import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/dal";
import OutboxList from "@/components/OutboxList";

export default function SinkronisasiPage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <SinkronisasiContent />
    </Suspense>
  );
}

async function SinkronisasiContent() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Antrean Sinkronisasi
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Operasi yang dibuat di perangkat ini (akun {user.username}).
          Operasi yang gagal karena koneksi akan dicoba lagi otomatis;
          operasi konflik tidak dikirim ulang otomatis.
        </p>
      </div>
      <OutboxList userId={user.id} />
    </main>
  );
}
