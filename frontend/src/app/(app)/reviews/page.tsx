import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheckIcon, EqualIcon } from "lucide-react";
import { decideReview } from "@/app/actions";
import { ActionButton } from "@/components/action-button";
import { MergeButton } from "@/components/merge-button";
import { Page } from "@/components/page";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet, type Review } from "@/lib/api";
import { fieldValue, label } from "@/lib/format";

export const metadata: Metadata = { title: "Revisões" };

export default async function Reviews() {
  const reviews = await apiGet<Review[]>("/v1/reviews");
  return (
    <Page title="Revisões" description="Cadastros com um dado em comum que a CDP não uniu por segurança. Decida se são a mesma pessoa.">
      {reviews.length === 0 && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><CircleCheckIcon /></EmptyMedia>
            <EmptyTitle>Nada para revisar</EmptyTitle>
            <EmptyDescription>Quando dois cadastros parecerem a mesma pessoa, eles aparecem aqui.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {reviews.map((r) => {
        const sides = [r.candidate, r.customer];
        const names = sides.map((s) => s.fields.name ?? "Sem nome") as [string, string];
        const same = (f: string) => Boolean(sides[0].fields[f]) && sides[0].fields[f] === sides[1].fields[f];
        const equal = ["name", "cpf", "email", "phone"].filter(same).map(label);
        const conflict = sides[0].fields.cpf && sides[1].fields.cpf && !same("cpf");
        return (
          <Card key={r.id} className="overflow-hidden">
            <CardHeader>
              <CardTitle>{names[0]} e {names[1]}</CardTitle>
              <CardDescription>
                {equal.length ? `Em comum: ${equal.join(", ")}.` : "Um dado de um cadastro anterior é igual."}
                {conflict && " Os CPFs são diferentes, o que costuma indicar pessoas diferentes."}
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              <Table className="border-y">
                <TableHeader><TableRow><TableHead className="w-28 pl-6">Campo</TableHead>{sides.map((s, i) => <TableHead key={s.id}><Link href={`/customers/${s.id}`} className="underline underline-offset-4">Ver cliente {i + 1}</Link></TableHead>)}</TableRow></TableHeader>
                <TableBody>
                  {["name", "cpf", "email", "phone"].map((f) => (
                    <TableRow key={f} className={same(f) ? "bg-accent" : undefined}>
                      <TableCell className="pl-6 text-muted-foreground"><span className="flex items-center gap-1.5">{label(f)}{same(f) && <EqualIcon className="size-3.5 text-primary" aria-label="igual nos dois" />}</span></TableCell>
                      {sides.map((s) => <TableCell key={s.id} className={same(f) ? "font-medium" : undefined}>{s.fields[f] ? fieldValue(f, s.fields[f]) : <span className="text-muted-foreground">Vazio</span>}</TableCell>)}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
            <CardFooter className="flex-wrap justify-end gap-2">
              <ActionButton variant="outline" action={decideReview.bind(null, r.id, false)} success="Mantidos separados.">São pessoas diferentes</ActionButton>
              <MergeButton id={r.id} names={names} />
            </CardFooter>
          </Card>
        );
      })}
    </Page>
  );
}
