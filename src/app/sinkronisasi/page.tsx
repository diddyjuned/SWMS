import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/dal";
import OutboxList from "@/components/OutboxList";
import Card, { CardContent } from "@/components/ui/Card";

export default function SinkronisasiPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat antrean sinkronisasi…
        </main>
      }
    >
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
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Antrean Sinkronisasi
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Operasi yang dibuat di perangkat ini (akun{" "}
          <strong className="text-foreground">@{user.username}</strong>).
          Operasi yang gagal karena koneksi akan dicoba lagi otomatis; operasi
          konflik tidak dikirim ulang otomatis.
        </p>
      </div>
      <Card>
        <CardContent className="p-5">
          <OutboxList userId={user.id} />
        </CardContent>
      </Card>
    </main>
  );
}
