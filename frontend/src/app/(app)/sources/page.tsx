import Link from "next/link";
import { syncNow } from "@/app/actions";
import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiGet, type Source } from "@/lib/api";
import { dateTime, label } from "@/lib/format";

const STATUS = { running: "Sincronizando", succeeded: "Em dia", failed: "Falhou" };

export default async function Sources() {
  const sources = await apiGet<Source[]>("/v1/sources");
  return (
    <>
      <PageTitle title="Fontes" hint="Cada fonte sincroniza sozinha a cada 6 horas.">
        <Button asChild><Link href="/sources/new">Conectar VTEX</Link></Button>
      </PageTitle>
      {sources.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma fonte conectada.</p>}
      {sources.map((s) => (
        <Card key={s.id}>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {s.name}
              <Badge variant={s.last_run?.status === "failed" ? "destructive" : "secondary"}>
                {s.last_run ? STATUS[s.last_run.status] : "Na fila"}
              </Badge>
            </CardTitle>
            <CardDescription>{label(s.kind)}</CardDescription>
            <CardAction>
              <form action={syncNow.bind(null, s.id)}>
                <Button variant="outline" size="sm" disabled={!s.last_run || s.last_run.status === "running"}>Sincronizar</Button>
              </form>
            </CardAction>
          </CardHeader>
          {s.last_run && (
            <CardContent className="grid gap-1 text-sm">
              <p>
                Última leitura em {dateTime(s.last_run.started_at)}: {s.last_run.customers.toLocaleString("pt-BR")} clientes
                e {s.last_run.orders.toLocaleString("pt-BR")} pedidos novos ou alterados
              </p>
              {s.last_run.error && <p className="break-words text-destructive">{s.last_run.error}</p>}
            </CardContent>
          )}
        </Card>
      ))}
    </>
  );
}
