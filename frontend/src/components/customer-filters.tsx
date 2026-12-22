"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SearchIcon, XIcon } from "lucide-react";
import { SourceDot } from "@/components/source-tag";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { label } from "@/lib/format";

export function CustomerFilters({ kinds }: { kinds: string[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(changes)) if (v) next.set(k, v); else next.delete(k);
    next.delete("page");
    start(() => router.replace(`${path}?${next}`, { scroll: false }));
  }
  const source = params.get("source") ?? "";
  const consent = params.get("consent") ?? "";

  return (
    <div className="flex flex-wrap gap-2">
      <InputGroup className="w-full sm:w-80">
        <InputGroupAddon>{pending ? <Spinner /> : <SearchIcon />}</InputGroupAddon>
        <InputGroupInput value={q} placeholder="Nome, CPF, e-mail ou telefone" aria-label="Buscar clientes" onChange={(e) => {
          const value = e.target.value;
          setQ(value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => update({ q: value }), 300);
        }} />
      </InputGroup>
      <Select value={source || "all"} onValueChange={(v) => update({ source: v === "all" ? "" : v })}>
        <SelectTrigger aria-label="Filtrar por fonte"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todas as fontes</SelectItem>
          {kinds.map((k) => <SelectItem key={k} value={k}><SourceDot kind={k} />{label(k)}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={consent || "all"} onValueChange={(v) => update({ consent: v === "all" ? "" : v })}>
        <SelectTrigger aria-label="Filtrar por consentimento"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Com ou sem aceite</SelectItem>
          <SelectItem value="email">Aceita e-mail</SelectItem>
        </SelectContent>
      </Select>
      {(q || source || consent) && (
        <Button variant="ghost" onClick={() => { clearTimeout(timer.current); setQ(""); update({ q: "", source: "", consent: "" }); }}><XIcon />Limpar</Button>
      )}
    </div>
  );
}
