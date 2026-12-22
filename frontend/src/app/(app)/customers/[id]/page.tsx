import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiGet, type Customer } from "@/lib/api";
import { dateTime, fieldValue, label, money } from "@/lib/format";

export default async function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  const c = await apiGet<Customer>(`/v1/customers/${encodeURIComponent(id)}`);
  const name = c.fields.find((f) => f.field === "name")?.value ?? "Sem nome";

  return (
    <>
      <PageTitle title={name} hint={`${c.totals.orders} ${c.totals.orders === 1 ? "pedido pago" : "pedidos pagos"} · ${money(c.totals.amount_cents)}`} />
      <div className="grid items-start gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Perfil</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {c.fields.map((f) => (
              <div key={f.field}>
                <p className="text-muted-foreground">{label(f.field)}</p>
                <p className="font-medium break-words">{fieldValue(f.field, f.value)}</p>
                <p className="text-xs text-muted-foreground">{label(f.source)}, {dateTime(f.observed_at)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="grid gap-6">
          <Card>
            <CardHeader><CardTitle>Consentimento</CardTitle></CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {c.consents.length === 0 && <p className="text-muted-foreground">Nenhum registro.</p>}
              {c.consents.map((k) => (
                <p key={k.channel} className="flex items-center justify-between gap-2">
                  {label(k.channel)}
                  <Badge variant={k.granted ? "secondary" : "destructive"}>{k.granted ? "Aceitou" : "Descadastrado"} em {dateTime(k.occurred_at)}</Badge>
                </p>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Cadastros unidos</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-sm">
              {c.profiles.map((p) => (
                <div key={p.id}>
                  <p className="font-medium">{p.source} <span className="font-normal text-muted-foreground">por {label(p.rule)}</span></p>
                  <p className="break-words text-muted-foreground">{[p.fields.name, p.fields.email].filter(Boolean).join(" · ") || p.external_id}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
      <Card>
        <CardHeader><CardTitle>Linha do tempo</CardTitle></CardHeader>
        <CardContent>
          {c.events.length === 0 && <p className="text-sm text-muted-foreground">Nenhum evento.</p>}
          <ol className="divide-y text-sm">
            {c.events.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-x-4 py-2">
                <span>{label(e.type)} <span className="text-muted-foreground">{e.properties.order_id}</span></span>
                <span className="tabular-nums">{e.amount_cents != null && money(e.amount_cents)} <span className="text-muted-foreground">{dateTime(e.occurred_at)}</span></span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </>
  );
}
