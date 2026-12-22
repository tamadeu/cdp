import type { Metadata } from "next";
import { PlugIcon, RefreshCwIcon } from "lucide-react";
import { syncNow } from "@/app/actions";
import { ActionButton } from "@/components/action-button";
import { AutoRefresh } from "@/components/auto-refresh";
import { ConnectVtex } from "@/components/connect-vtex";
import { Page } from "@/components/page";
import { SourceDot } from "@/components/source-tag";
import { SyncStatus } from "@/components/sync-status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSources, type Run } from "@/lib/api";
import { dateTime, label, number } from "@/lib/format";

export const metadata: Metadata = { title: "Fontes" };

const COMING = [
  { kind: "guru", text: "Assinantes do clube, planos e cancelamentos" },
  { kind: "sap_b1", text: "Clientes e notas do SAP Business One" },
  { kind: "csv", text: "Planilhas exportadas de qualquer sistema" },
];

function duration(run: Run) {
  if (!run.finished_at) return "Em andamento";
  const s = Math.max(1, Math.round((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

export default async function Sources() {
  const sources = await getSources();
  return (
    <Page title="Fontes" description="De onde vêm os dados dos seus clientes. Cada fonte se atualiza a cada 6 horas."
      actions={<ConnectVtex><Button><PlugIcon />Conectar VTEX</Button></ConnectVtex>}>
      <AutoRefresh active={sources.some((s) => !s.last_run || s.last_run.status === "running")} />
      {sources.map((s) => {
        const next = s.next_run && s.last_run?.status !== "running" ? s.next_run : null;
        return (
          <Card key={s.id} className="overflow-hidden pb-0">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2.5"><SourceDot kind={s.kind} className="size-2.5" />{s.name}<SyncStatus run={s.last_run} /></CardTitle>
              <CardDescription>{label(s.kind)}{next && `, próxima leitura em ${dateTime(next)}`}</CardDescription>
              <CardAction>
                <ActionButton variant="outline" size="sm" action={syncNow.bind(null, s.id)} success="Sincronização pedida. Começa em alguns segundos."
                  disabled={!s.last_run || s.last_run.status === "running"}><RefreshCwIcon />Sincronizar</ActionButton>
              </CardAction>
            </CardHeader>
            {s.last_run?.status === "failed" && (
              <CardContent><Alert variant="destructive"><AlertTitle>A última leitura parou</AlertTitle><AlertDescription className="break-words">{s.last_run.error} A CDP tenta de novo sozinha.</AlertDescription></Alert></CardContent>
            )}
            {s.runs.length > 0 && (
              <Table className="border-t">
                <TableHeader><TableRow><TableHead className="pl-6">Leitura</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Clientes</TableHead><TableHead className="text-right">Pedidos</TableHead><TableHead className="pr-6 text-right">Duração</TableHead></TableRow></TableHeader>
                <TableBody>
                  {s.runs.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="pl-6 tabular-nums">{dateTime(r.started_at)}</TableCell>
                      <TableCell>{r.status === "succeeded" ? "Concluída" : r.status === "failed" ? <span className="text-destructive">Falhou</span> : "Em andamento"}</TableCell>
                      <TableCell className="text-right tabular-nums">{number(r.customers)}</TableCell><TableCell className="text-right tabular-nums">{number(r.orders)}</TableCell>
                      <TableCell className="pr-6 text-right tabular-nums">{duration(r)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        );
      })}
      <section className="grid gap-3">
        <h2 className="font-semibold">Próximos conectores</h2>
        <div className="grid divide-y rounded-lg border">
          {COMING.map((c) => (
            <div key={c.kind} className="flex items-center gap-3 px-4 py-3 text-sm">
              <SourceDot kind={c.kind} className="size-2.5" />
              <div className="flex-1"><p className="font-medium">{label(c.kind)}</p><p className="text-muted-foreground">{c.text}</p></div>
              <Badge variant="outline">Em breve</Badge>
            </div>
          ))}
        </div>
      </section>
    </Page>
  );
}
