"use client";

import { useTransition } from "react";
import { GitMergeIcon } from "lucide-react";
import { toast } from "sonner";
import { decideReview } from "@/app/actions";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export function MergeButton({ id, names }: { id: number; names: [string, string] }) {
  const [pending, start] = useTransition();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button disabled={pending}>{pending ? <Spinner /> : <GitMergeIcon />}Unir clientes</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unir {names[0]} e {names[1]}?</AlertDialogTitle>
          <AlertDialogDescription>
            Pedidos, contatos e consentimentos passam a formar um cliente só. O histórico fica guardado, mas o painel ainda não tem um botão para desfazer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => start(async () => {
            const result = await decideReview(id, true).catch(() => ({ error: "Sem resposta do servidor. Tente de novo." }));
            if (result?.error) toast.error(result.error); else toast.success("Clientes unidos.");
          })}>Unir clientes</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
