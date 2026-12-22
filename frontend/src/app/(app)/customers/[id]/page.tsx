import type { Metadata } from "next";
import { BanIcon, CheckIcon, CreditCardIcon, MailIcon, MailXIcon, PhoneIcon, ShoppingBagIcon } from "lucide-react";
import { Page } from "@/components/page";
import { SourceDot, SourceTag } from "@/components/source-tag";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiGet, type Customer } from "@/lib/api";
import { date, dateTime, fieldValue, label, money, number, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Cliente" };

const EVENT_ICONS: Record<string, typeof CheckIcon> = { order_created: ShoppingBagIcon, order_paid: CreditCardIcon, order_canceled: BanIcon };

export default async function CustomerDetail({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  const c = await apiGet<Customer>(`/v1/customers/${encodeURIComponent(id)}`);
  const value = (f: string) => c.fields.find((x) => x.field === f)?.value;
  const email = c.consents.find((k) => k.channel === "email");
  const facts = [
    ["Total gasto", money(c.totals.amount_cents)],
    ["Pedidos pagos", number(c.totals.orders)],
    ["Gasto médio", c.totals.orders ? money(c.totals.amount_cents / c.totals.orders) : "Sem compras"],
    ["Última compra", c.totals.last_order ? date(c.totals.last_order) : "Nunca comprou"],
  ];

  return (
    <Page title={value("name") ?? "Sem nome"} parent={{ href: "/customers", title: "Clientes" }}
      description={c.totals.first_order ? `Cliente desde ${date(c.totals.first_order)}` : "Ainda não comprou"}
      actions={
        <div className="flex flex-wrap gap-2">
          {value("email") && <Badge variant="outline" className="h-7 font-normal"><MailIcon />{value("email")}</Badge>}
          {value("phone") && <Badge variant="outline" className="h-7 font-normal"><PhoneIcon />{fieldValue("phone", value("phone")!)}</Badge>}
          <Badge variant="secondary" className="h-7">{email?.granted ? <CheckIcon /> : <MailXIcon />}{email ? (email.granted ? "Aceita e-mail" : "Descadastrado") : "Sem aceite de e-mail"}</Badge>
        </div>
      }>
      <Card className="py-0">
        <dl className="grid grid-cols-2 lg:grid-cols-4">
          {facts.map(([k, v], i) => (
            <div key={k} className={cn("p-5", i % 2 && "border-l", i > 1 && "max-lg:border-t", i === 2 && "lg:border-l")}>
              <dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-lg font-semibold tracking-tight">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Tabs defaultValue="profile" className="gap-4">
        <TabsList><TabsTrigger value="profile">Perfil</TabsTrigger><TabsTrigger value="timeline">Histórico</TabsTrigger><TabsTrigger value="consent">Consentimento</TabsTrigger></TabsList>
        <TabsContent value="profile"><Provenance c={c} /></TabsContent>
        <TabsContent value="timeline">
          <Card>
            <CardHeader><CardTitle>Histórico</CardTitle><CardDescription>{c.events.length === 100 ? "Os 100 eventos mais recentes" : plural(c.events.length, "evento", "eventos")}</CardDescription></CardHeader>
            <CardContent>
              <ol className="text-sm">
                {c.events.map((e, i) => {
                  const Icon = EVENT_ICONS[e.type] ?? CheckIcon;
                  return (
                    <li key={e.id} className="relative flex gap-4 pb-6 last:pb-0">
                      {i < c.events.length - 1 && <span aria-hidden="true" className="absolute top-8 bottom-0 left-4 w-px bg-border" />}
                      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary", e.type === "order_canceled" && "text-destructive")}><Icon className="size-4" /></span>
                      <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4 pt-1.5">
                        <p><span className="font-medium">{label(e.type)}</span> <span className="text-muted-foreground">{e.properties.order_id}</span></p>
                        <p className="tabular-nums">{e.amount_cents != null && money(e.amount_cents)} <span className="ml-2 text-muted-foreground">{dateTime(e.occurred_at)}</span></p>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {c.events.length === 0 && <p className="text-sm text-muted-foreground">Nenhum evento ainda.</p>}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="consent">
          <Card>
            <CardHeader><CardTitle>Consentimento</CardTitle><CardDescription>Vale o registro mais recente de cada canal</CardDescription></CardHeader>
            <CardContent className="divide-y text-sm">
              {c.consents.map((k) => (
                <div key={k.channel} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <div><p className="font-medium">{label(k.channel)}</p><p className="text-muted-foreground">{dateTime(k.occurred_at)}, origem: {k.origin}</p></div>
                  <Badge variant={k.granted ? "secondary" : "destructive"}>{k.granted ? <CheckIcon /> : <BanIcon />}{k.granted ? "Aceitou" : "Descadastrado"}</Badge>
                </div>
              ))}
              {c.consents.length === 0 && <p className="text-muted-foreground">Nenhum aceite registrado. Não envie campanhas para este cliente.</p>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </Page>
  );
}

/** O que cada cadastro diz e qual valor venceu em cada campo. */
function Provenance({ c }: { c: Customer }) {
  return (
    <Card className="overflow-hidden pb-0">
      <CardHeader>
        <CardTitle>De onde vem cada dado</CardTitle>
        <CardDescription>{c.profiles.length === 1 ? "Este cliente tem um cadastro só." : `${c.profiles.length} cadastros formam este perfil. O valor em uso aparece marcado.`}</CardDescription>
      </CardHeader>
      <Table className="border-t">
        <TableHeader>
          <TableRow>
            <TableHead className="pl-6">Campo</TableHead><TableHead className="bg-accent">Em uso</TableHead>
            {c.profiles.map((p) => (
              <TableHead key={p.id} className="h-auto py-2.5"><SourceTag kind={p.kind} name={p.source} /><p className="mt-1 text-xs font-normal text-muted-foreground">{p.rule === "new" || p.rule === "manual" ? label(p.rule) : `Unido por ${label(p.rule)}`}</p></TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {["name", "cpf", "email", "phone"].map((field) => {
            const used = c.fields.find((f) => f.field === field);
            return (
              <TableRow key={field}>
                <TableCell className="pl-6 text-muted-foreground">{label(field)}</TableCell>
                <TableCell className="bg-accent">
                  {used ? <><p className="font-medium">{fieldValue(field, used.value)}</p><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><SourceDot kind={used.source} />{label(used.source)}, {date(used.observed_at)}</p></> : <span className="text-muted-foreground">Vazio</span>}
                </TableCell>
                {c.profiles.map((p) => {
                  const v = p.fields[field];
                  return <TableCell key={p.id} className={cn(v !== used?.value && "text-muted-foreground")}>{v ? <span className="flex items-center gap-1.5">{fieldValue(field, v)}{v === used?.value && <CheckIcon className="size-3.5 text-primary" aria-label="em uso" />}</span> : "Vazio"}</TableCell>;
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
