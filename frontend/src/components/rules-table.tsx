"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveRule } from "@/app/actions";
import { SourceDot } from "@/components/source-tag";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Source } from "@/lib/api";
import { label } from "@/lib/format";

const RECENT = "recent";
const HINTS: Record<string, string> = {
  name: "Como o cliente aparece no painel", cpf: "Principal chave para unir cadastros",
  email: "Usado em campanhas e para unir", phone: "Usado em campanhas",
};

export function RulesTable({ sources, rules }: { sources: Source[]; rules: Partial<Record<string, string[]>> }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="min-w-40 pl-6">Campo</TableHead>
          {sources.map((s, i) => <TableHead key={s.id}>{i + 1}ª opção</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>{Object.keys(HINTS).map((f) => <RuleRow key={f} field={f} sources={sources} saved={rules[f] ?? []} />)}</TableBody>
    </Table>
  );
}

function RuleRow({ field, sources, saved }: { field: string; sources: Source[]; saved: string[] }) {
  const [order, setOrder] = useState(saved);
  const [pending, start] = useTransition();

  function choose(position: number, value: string) {
    // "Mais recente" encerra a lista; escolher uma fonte já usada muda a posição dela.
    const kept = order.slice(0, position);
    const next = value === RECENT ? kept : [...kept, value, ...order.slice(position + 1).filter((id) => id !== value)];
    const previous = order;
    setOrder(next);
    start(async () => {
      const result = await saveRule(field, next).catch(() => ({ error: "Sem resposta do servidor. Tente de novo." }));
      if (result?.error) { setOrder(previous); toast.error(result.error); }
      else toast.success(`Regra de ${label(field)} salva.`);
    });
  }

  return (
    <TableRow>
      <TableCell className="pl-6 whitespace-normal"><p className="font-medium">{label(field)}</p><p className="text-xs text-muted-foreground">{HINTS[field]}</p></TableCell>
      {sources.map((_, i) => (
        <TableCell key={i}>
          {i <= order.length && (
            <Select value={order[i] ?? RECENT} onValueChange={(v) => choose(i, v)} disabled={pending}>
              <SelectTrigger className="w-36 sm:w-44" aria-label={`${label(field)}, ${i + 1}ª opção`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={RECENT}>Mais recente</SelectItem>
                {sources.filter((s) => !order.slice(0, i).includes(s.id)).map((s) => (
                  <SelectItem key={s.id} value={s.id}><SourceDot kind={s.kind} />{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </TableCell>
      ))}
    </TableRow>
  );
}
