import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loginAction } from "./actions";
import { getCurrentUser } from "@/lib/auth/dal";
import { roleHomePath } from "@/lib/auth";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import Input, { Field } from "@/components/ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

type LoginPageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

export default function LoginPage(props: LoginPageProps) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-10">
      <Card>
        <CardHeader className="items-center text-center">
          <CardTitle className="text-2xl">Masuk ke SWMS Kapal</CardTitle>
          <CardDescription>
            Smart Warehouse Management System untuk kapal eksplorasi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense
            fallback={<p className="text-center text-sm text-secondary">Memuat…</p>}
          >
            <LoginSection searchParams={props.searchParams} />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}

async function LoginSection({ searchParams }: LoginPageProps) {
  const currentUser = await getCurrentUser();
  if (currentUser) {
    redirect(roleHomePath(currentUser.role));
  }

  const { error } = await searchParams;

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <Alert variant="error">
          Username atau kata sandi salah, atau akun sedang nonaktif.
        </Alert>
      ) : null}

      <form action={loginAction} className="flex flex-col gap-4">
        <Field label="Username" htmlFor="username">
          <Input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            required
          />
        </Field>
        <Field label="Kata sandi" htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        <Button type="submit" size="lg" className="w-full">
          Masuk
        </Button>
      </form>

      <p className="text-center text-sm text-secondary dark:text-slate-400">
        Akun awal (kata sandi <code>swmskapal1</code>): peminta1, peminta2,
        gudang, approver, admin.
      </p>
    </div>
  );
}
