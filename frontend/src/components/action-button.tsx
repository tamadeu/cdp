"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { FormState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** Botão que chama uma ação do servidor e avisa o resultado. */
export function ActionButton({ action, success, children, disabled, ...props }: Omit<React.ComponentProps<typeof Button>, "onClick"> & {
  action: () => Promise<FormState>;
  success: string;
}) {
  const [pending, start] = useTransition();
  return (
    <Button {...props} disabled={disabled || pending} onClick={() => start(async () => {
      const result = await action().catch((): FormState => ({ error: "Sem resposta do servidor. Tente de novo." }));
      if (result?.error) toast.error(result.error);
      else toast.success(success);
    })}>
      {pending && <Spinner />}{children}
    </Button>
  );
}
