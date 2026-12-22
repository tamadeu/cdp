import type { Metadata } from "next";
import { login } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Logo } from "@/components/logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export const metadata: Metadata = { title: "Entrar" };

export default function Login() {
  return (
    <main className="grid min-h-dvh content-center justify-items-center gap-6 bg-sidebar p-4">
      <div className="flex items-center gap-2.5 text-primary">
        <Logo className="size-8" /><span className="text-2xl font-semibold tracking-tight">CDP</span>
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-lg">Entrar</CardTitle>
          <CardDescription>Use a chave de acesso da sua empresa.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={login} submit="Entrar">
            <Field>
              <FieldLabel htmlFor="key">Chave de acesso</FieldLabel>
              <Input id="key" name="key" type="password" placeholder="cdp_…" autoComplete="current-password" required />
              <FieldDescription>Começa com cdp_ e é mostrada uma vez, ao criar a empresa.</FieldDescription>
            </Field>
          </ActionForm>
        </CardContent>
      </Card>
    </main>
  );
}
