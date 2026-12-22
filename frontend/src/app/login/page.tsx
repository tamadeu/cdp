import { login } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function Login() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center p-4">
      <Card>
        <CardHeader>
          <CardTitle>Entrar na CDP</CardTitle>
          <CardDescription>Use a chave de acesso da sua empresa.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={login} submit="Entrar">
            <div className="grid gap-2">
              <Label htmlFor="key">Chave de acesso</Label>
              <Input id="key" name="key" type="password" autoComplete="current-password" required />
            </div>
          </ActionForm>
        </CardContent>
      </Card>
    </main>
  );
}
