import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/dal";
import { changePasswordAction } from "@/lib/auth/actions";
import { redirect } from "next/navigation";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import Input, { Field } from "@/components/ui/Input";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

type PageProps = {
  searchParams: Promise<{ error?: string | string[]; sukses?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali isian: kata sandi baru minimal 6 karakter dan konfirmasi harus sama.",
  salah: "Kata sandi saat ini salah.",
};

export default function GantiSandiPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <GantiSandiContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function GantiSandiContent({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const params = await searchParams;
  const errorMessage =
    typeof params.error === "string" ? ERROR_MESSAGES[params.error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Ganti Kata Sandi
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          {user.nama} ({user.username})
          {user.isKoordinator ? " · Koordinator" : ""}. Ganti sandi
          membutuhkan koneksi internet (tidak disimpan di antrean offline
          demi keamanan).
        </p>
      </div>
      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}
      {params.sukses === "1" ? (
        <Alert variant="success">Kata sandi berhasil diganti.</Alert>
      ) : null}
      <Card>
        <CardHeader className="p-5 pb-0">
          <CardTitle className="text-base">Kata Sandi Baru</CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <form action={changePasswordAction} className="flex flex-col gap-4">
            <Field label="Kata sandi saat ini" htmlFor="currentPassword">
              <Input
                id="currentPassword"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
              />
            </Field>
            <Field label="Kata sandi baru (min. 6 karakter)" htmlFor="newPassword">
              <Input
                id="newPassword"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
              />
            </Field>
            <Field label="Konfirmasi kata sandi baru" htmlFor="confirmPassword">
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
              />
            </Field>
            <Button type="submit" size="lg" className="w-full">
              Simpan Kata Sandi Baru
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
