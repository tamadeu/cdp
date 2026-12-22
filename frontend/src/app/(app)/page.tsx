import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, type CustomerRow } from "@/lib/api";
import { fieldValue, label } from "@/lib/format";

export default async function Customers({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const page = Math.max(0, Math.trunc(Number(params.page)) || 0);
  const query = (p: number) => new URLSearchParams({ q, page: String(p) }).toString();
  const { items, has_more } = await apiGet<{ items: CustomerRow[]; has_more: boolean }>(`/v1/customers?${query(page)}`);

  return (
    <>
      <PageTitle title="Clientes">
        <form className="flex w-full gap-2 sm:w-96">
          <Input name="q" defaultValue={q} placeholder="Nome, CPF, e-mail ou telefone" aria-label="Buscar clientes" />
          <Button variant="secondary">Buscar</Button>
        </form>
      </PageTitle>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {q ? "Nenhum cliente encontrado." : <>Nenhum cliente ainda. <Link className="underline" href="/sources/new">Conecte uma loja VTEX</Link> para começar.</>}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow><TableHead>Nome</TableHead><TableHead>E-mail</TableHead><TableHead>CPF</TableHead><TableHead>Fontes</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {items.map((c) => (
              <TableRow key={c.id}>
                <TableCell><Link className="font-medium hover:underline" href={`/customers/${c.id}`}>{c.fields.name ?? "Sem nome"}</Link></TableCell>
                <TableCell>{c.fields.email ?? "–"}</TableCell>
                <TableCell className="tabular-nums">{c.fields.cpf ? fieldValue("cpf", c.fields.cpf) : "–"}</TableCell>
                <TableCell className="space-x-1">{c.sources.map((s) => <Badge key={s} variant="secondary">{label(s)}</Badge>)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {(page > 0 || has_more) && (
        <div className="flex justify-between">
          {page > 0 ? <Button asChild variant="outline"><Link href={`/?${query(page - 1)}`}>Anterior</Link></Button> : <span />}
          {has_more && <Button asChild variant="outline"><Link href={`/?${query(page + 1)}`}>Próxima</Link></Button>}
        </div>
      )}
    </>
  );
}
