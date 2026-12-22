"use client";

import { startTransition, useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/app/actions";

/** Formulário que mostra o erro devolvido pela ação e trava o botão durante o envio. */
export function ActionForm({ action, submit, children }: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  children: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      className="grid gap-4"
      // Enviar por aqui, e não por `action`, preserva o que foi digitado quando há erro.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {children}
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Enviando…" : submit}</Button>
    </form>
  );
}
