import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon, UsersIcon } from "lucide-react";
import { CustomerFilters } from "@/components/customer-filters";
import { Page } from "@/components/page";
import { SourceTag } from "@/components/source-tag";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, getSources, type CustomerPage } from "@/lib/api";
import { date, fieldValue, initials, money, number, plural } from "@/lib/format";

export const metadata: Metadata = { title: "Clientes" };

export default async function Customers({ searchParams }: PageProps<"/customers">) {
  const params = await searchParams;
  const get = (k: string) => (typeof params[k] === "string" ? params[k] : "");
  const page = Math.max(0, Math.trunc(Number(get("page"))) || 0);
  const filters = { q: get("q"), source: get("source"), consent: get("consent") };
  const query = new URLSearchParams({ q: filters.q, source: filters.source, email_consent: String(filters.consent === "email"), page: String(page) });
  const [{ items, total, page_size }, sources] = await Promise.all([apiGet<CustomerPage>(`/v1/customers?${query}`), getSources()]);
  const link = (p: number) => `/customers?${new URLSearchParams(Object.entries({ ...filters, page: p ? String(p) : "" }).filter(([, v]) => v))}`;
  const filtered = Boolean(filters.q || filters.source || filters.consent);

  return (
    <Page title="Clientes" description="Um perfil por pessoa, com os dados de todas as fontes.">
      <CustomerFilters kinds={[...new Set(sources.map((s) => s.kind))]} />
      {items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><UsersIcon /></EmptyMedia>
            <EmptyTitle>{page > 0 ? "Essa página não existe" : filtered ? "Nenhum cliente com esses filtros" : "Nenhum cliente ainda"}</EmptyTitle>
            <EmptyDescription>
              {page > 0 ? <Link href={link(0)}>Voltar para a primeira</Link>
                : filtered ? "Confira a busca ou limpe os filtros."
                : <>Os clientes aparecem aqui assim que uma <Link href="/sources">fonte</Link> for importada.</>}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-3">
          <Card className="overflow-hidden py-0">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow>
                  <TableHead className="pl-4">Cliente</TableHead><TableHead>CPF</TableHead><TableHead>Fontes</TableHead>
                  <TableHead className="text-right">Pedidos</TableHead><TableHead className="text-right">Total gasto</TableHead><TableHead className="pr-4 text-right">Última compra</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((c) => (
                  <TableRow key={c.id} className="relative">
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-3">
                        <Avatar><AvatarFallback className="text-xs">{initials(c.fields.name)}</AvatarFallback></Avatar>
                        <div>
                          {/* O link cobre a linha inteira. */}
                          <Link href={`/customers/${c.id}`} className="font-medium after:absolute after:inset-0 focus-visible:underline focus-visible:outline-none">{c.fields.name ?? "Sem nome"}</Link>
                          <p className="text-muted-foreground">{c.fields.email ?? "Sem e-mail"}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">{c.fields.cpf ? fieldValue("cpf", c.fields.cpf) : <span className="text-muted-foreground">Não informado</span>}</TableCell>
                    <TableCell><div className="flex gap-1">{c.sources.map((s) => <SourceTag key={s} kind={s} />)}</div></TableCell>
                    <TableCell className="text-right tabular-nums">{number(c.totals.orders)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.totals.amount_cents)}</TableCell>
                    <TableCell className="pr-4 text-right tabular-nums">{c.totals.last_order ? date(c.totals.last_order) : <span className="text-muted-foreground">Nunca</span>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <p>{total > page_size ? `${number(page * page_size + 1)} a ${number(page * page_size + items.length)} de ` : ""}{plural(total, "cliente", "clientes")}</p>
            {total > page_size && (
              <div className="flex gap-2">
                <PageLink href={page > 0 ? link(page - 1) : null}><ChevronLeftIcon />Anterior</PageLink>
                <PageLink href={(page + 1) * page_size < total ? link(page + 1) : null}>Próxima<ChevronRightIcon /></PageLink>
              </div>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}

function PageLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  return href
    ? <Button asChild variant="outline" size="sm"><Link href={href}>{children}</Link></Button>
    : <Button variant="outline" size="sm" disabled>{children}</Button>;
}
