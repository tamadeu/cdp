"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GitMergeIcon, LayoutDashboardIcon, PlugIcon, SearchIcon, SlidersHorizontalIcon, UserIcon, UsersIcon } from "lucide-react";
import { searchCustomers } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const PAGES = [
  { href: "/", title: "Visão geral", icon: LayoutDashboardIcon },
  { href: "/customers", title: "Clientes", icon: UsersIcon },
  { href: "/reviews", title: "Revisões", icon: GitMergeIcon },
  { href: "/sources", title: "Fontes", icon: PlugIcon },
  { href: "/rules", title: "Regras", icon: SlidersHorizontalIcon },
];
type Found = Awaited<ReturnType<typeof searchCustomers>>;

export function SearchCommand() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ q: string; items: Found; failed?: boolean }>({ q: "", items: [] });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) return;
    let current = true; // ignora respostas de buscas anteriores
    const timer = setTimeout(() => {
      searchCustomers(q).then(
        (items) => current && setResult({ q, items }),
        () => current && setResult({ q, items: [], failed: true }),
      );
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [q]);

  const term = q.trim().toLowerCase();
  const pages = PAGES.filter((p) => p.title.toLowerCase().includes(term));
  const customers = term.length >= 2 ? result.items : [];
  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };

  return (
    <>
      <Button variant="outline" size="sm" className="text-muted-foreground sm:w-68 sm:justify-start" onClick={() => setOpen(true)}>
        <SearchIcon />
        <span className="max-sm:sr-only">Buscar cliente ou página</span>
        <kbd className="ml-auto hidden font-sans text-xs sm:inline">Ctrl K</kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[15%] translate-y-0 overflow-hidden p-0" showCloseButton={false}>
          <DialogTitle className="sr-only">Buscar</DialogTitle>
          <DialogDescription className="sr-only">Encontre um cliente ou vá para uma página.</DialogDescription>
          <Command shouldFilter={false} className="[&_[data-slot=command-input-wrapper]]:h-12">
            <CommandInput value={q} onValueChange={setQ} placeholder="Nome, CPF, e-mail, telefone ou página" />
            <CommandList>
              <CommandEmpty>
                {term.length >= 2 && result.q !== q ? "Buscando…" : result.failed ? "A busca falhou. Tente de novo." : "Nada encontrado."}
              </CommandEmpty>
              {customers.length > 0 && (
                <CommandGroup heading="Clientes">
                  {customers.map((c) => (
                    <CommandItem key={c.id} value={c.id} onSelect={() => go(`/customers/${c.id}`)}>
                      <UserIcon />{c.name}<span className="ml-auto truncate text-muted-foreground">{c.email}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {pages.length > 0 && (
                <CommandGroup heading="Páginas">
                  {pages.map((p) => <CommandItem key={p.href} value={p.href} onSelect={() => go(p.href)}><p.icon />{p.title}</CommandItem>)}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
