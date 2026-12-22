import Link from "next/link";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, GitMergeIcon } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { ConnectVtex } from "@/components/connect-vtex";
import { MonthlyChart } from "@/components/monthly-chart";
import { Page } from "@/components/page";
import { SourceDot } from "@/components/source-tag";
import { SyncStatus } from "@/components/sync-status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { apiGet, getMe, getSources, type Overview } from "@/lib/api";
import { dateTime, label, money, number, percent, plural } from "@/lib/format";

export default async function Home() {
  const [me, sources, o] = await Promise.all([getMe(), getSources(), apiGet<Overview>("/v1/overview")]);
  if (sources.length === 0) return <Welcome />;
  const { last_30_days: now, previous_30_days: before } = o;

  return (
    <Page title="Visão geral" description={`Os clientes de ${me.name}, reunidos de todas as fontes.`}>
      <AutoRefresh active={sources.some((s) => !s.last_run || s.last_run.status === "running")} />
      {me.open_reviews > 0 && (
        <Alert>
          <GitMergeIcon />
          <AlertTitle>{plural(me.open_reviews, "possível duplicado espera", "possíveis duplicados esperam")} sua decisão</AlertTitle>
          <AlertDescription><Link href="/reviews" className="font-medium text-primary underline underline-offset-4">Revisar agora</Link></AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat title="Clientes" value={number(o.customers)} note={`${plural(o.profiles, "cadastro reunido", "cadastros reunidos")}`} />
        <Stat title="Receita em 30 dias" value={money(now.amount_cents)} change={[now.amount_cents, before.amount_cents]} />
        <Stat title="Compraram em 30 dias" value={number(now.buyers)} change={[now.buyers, before.buyers]} />
        <Stat title="Aceitam e-mail" value={number(o.email_consent)} note={`${percent(o.email_consent, o.customers)}% dos clientes`} />
      </div>
      <MonthlyChart months={o.months} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Dados preenchidos</CardTitle><CardDescription>Quantos clientes têm cada informação válida</CardDescription></CardHeader>
          <CardContent className="grid gap-4">
            {["name", "cpf", "email", "phone"].map((f) => (
              <div key={f} className="grid gap-1.5 text-sm">
                <div className="flex justify-between"><span>{label(f)}</span><span className="text-muted-foreground tabular-nums">{number(o.completeness[f])} ({percent(o.completeness[f], o.customers)}%)</span></div>
                <Progress value={percent(o.completeness[f], o.customers)} aria-label={label(f)} />
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Fontes</CardTitle>
            <CardDescription>{plural(o.multi_source, "cliente aparece", "clientes aparecem")} em mais de uma</CardDescription>
            <CardAction><Button asChild variant="outline" size="sm"><Link href="/sources">Gerenciar</Link></Button></CardAction>
          </CardHeader>
          <CardContent className="divide-y text-sm">
            {sources.map((s) => (
              <div key={s.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <SourceDot kind={s.kind} className="size-2.5" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{s.name}</p>
                  <p className="text-muted-foreground">{s.last_run ? `Última leitura em ${dateTime(s.last_run.started_at)}` : "Primeira leitura na fila"}</p>
                </div>
                <SyncStatus run={s.last_run} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}

function Stat({ title, value, note, change }: { title: string; value: string; note?: string; change?: [number, number] }) {
  const [now, before] = change ?? [0, 0];
  const diff = before ? Math.round(((now - before) / before) * 100) : null;
  return (
    <Card className="gap-1 py-5">
      <CardHeader className="px-4 sm:px-5"><CardDescription>{title}</CardDescription></CardHeader>
      <CardContent className="px-4 sm:px-5">
        <p className="text-lg font-semibold tracking-tight sm:text-2xl">{value}</p>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          {diff !== null && diff !== 0 && (diff > 0 ? <ArrowUpIcon className="size-3.5" /> : <ArrowDownIcon className="size-3.5" />)}
          {note ?? (diff === null ? "Sem vendas nos 30 dias anteriores" : diff === 0 ? "Igual aos 30 dias anteriores" : `${Math.abs(diff)}% ${diff > 0 ? "acima" : "abaixo"} dos 30 anteriores`)}
        </p>
      </CardContent>
    </Card>
  );
}

function Welcome() {
  const steps = [
    { title: "Criar a empresa", text: "Feito. Você já está dentro do painel.", done: true },
    { title: "Conectar a loja VTEX", text: "Clientes e pedidos entram sozinhos e se atualizam a cada 6 horas.", action: true },
    { title: "Conferir os duplicados", text: "Cadastros com o mesmo CPF se unem sem você. Os casos duvidosos ficam para sua decisão." },
  ];
  return (
    <Page title="Comece pela sua loja" description="Em três passos, os cadastros espalhados viram um perfil por cliente.">
      <Card className="max-w-2xl py-2">
        <CardContent>
          <ol className="divide-y">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-4 py-5">
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-medium ${s.done ? "bg-primary text-primary-foreground" : "border"}`}>
                  {s.done ? <CheckIcon className="size-4" aria-label="Concluído" /> : i + 1}
                </span>
                <div className="grid justify-items-start gap-1">
                  <h2 className="font-medium">{s.title}</h2>
                  <p className="text-sm text-muted-foreground">{s.text}</p>
                  {s.action && <ConnectVtex><Button className="mt-2">Conectar VTEX</Button></ConnectVtex>}
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </Page>
  );
}
