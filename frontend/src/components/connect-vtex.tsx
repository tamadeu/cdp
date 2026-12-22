"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createVtexSource } from "@/app/actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";

export function ConnectVtex({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    start(async () => {
      const result = await createVtexSource(undefined, data);
      setError(result?.error);
      if (result?.ok) {
        setOpen(false);
        toast.success("Loja conectada. A importação já começou.");
        router.push("/sources");
      }
    });
  }

  return (
    <Sheet open={open} onOpenChange={(v) => { setOpen(v); setError(undefined); }}>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <form onSubmit={submit} className="flex flex-1 flex-col">
          <SheetHeader>
            <SheetTitle>Conectar loja VTEX</SheetTitle>
            <SheetDescription>Use uma chave só de leitura, com acesso a pedidos (OMS) e ao Master Data. Ela fica cifrada no banco.</SheetDescription>
          </SheetHeader>
          <FieldGroup className="px-4">
            <Field>
              <FieldLabel htmlFor="name">Nome da fonte</FieldLabel>
              <Input id="name" name="name" placeholder="Loja principal" required />
            </Field>
            <Field>
              <FieldLabel htmlFor="account">Conta VTEX</FieldLabel>
              <InputGroup>
                <InputGroupInput id="account" name="account" placeholder="minhaloja" autoCapitalize="none" required />
                <InputGroupAddon align="inline-end"><InputGroupText>.myvtex.com</InputGroupText></InputGroupAddon>
              </InputGroup>
              <FieldDescription>É o nome antes de .myvtex.com no endereço do admin.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="app_key">App Key</FieldLabel>
              <Input id="app_key" name="app_key" placeholder="vtexappkey-minhaloja-ABCDEF" autoComplete="off" required />
            </Field>
            <Field>
              <FieldLabel htmlFor="app_token">App Token</FieldLabel>
              <Input id="app_token" name="app_token" type="password" autoComplete="new-password" required />
            </Field>
            <Field>
              <FieldLabel htmlFor="start_date">Importar pedidos desde</FieldLabel>
              <Input id="start_date" name="start_date" type="date" />
              <FieldDescription>Em branco, importa os últimos dois anos. Para um teste rápido, use 30 dias atrás.</FieldDescription>
            </Field>
            {error && (
              <Alert variant="destructive">
                <AlertTitle>A loja não foi conectada</AlertTitle>
                <AlertDescription className="first-letter:uppercase">{error}</AlertDescription>
              </Alert>
            )}
          </FieldGroup>
          <SheetFooter>
            <Button type="submit" disabled={pending}>{pending && <Spinner />}{pending ? "Testando a chave" : "Testar e conectar"}</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
