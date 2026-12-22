"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Month } from "@/lib/api";
import { money, monthName, number, plural } from "@/lib/format";

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const config = { value: { label: "Valor", color: "var(--chart-1)" } } satisfies ChartConfig;

export function MonthlyChart({ months }: { months: Month[] }) {
  const [metric, setMetric] = useState("amount");
  const data = months.map((m) => ({ ...m, value: metric === "amount" ? m.amount_cents / 100 : m.orders }));
  const total = metric === "amount"
    ? money(months.reduce((s, m) => s + m.amount_cents, 0))
    : plural(months.reduce((s, m) => s + m.orders, 0), "pedido", "pedidos");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Vendas por mês</CardTitle>
        <CardDescription>{total} nos últimos 12 meses, sem os cancelados</CardDescription>
        <CardAction>
          <Tabs value={metric} onValueChange={setMetric}>
            <TabsList><TabsTrigger value="amount">Receita</TabsTrigger><TabsTrigger value="orders">Pedidos</TabsTrigger></TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>
      <CardContent className="px-2 sm:px-6">
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tick={{ fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} tickMargin={8} minTickGap={4} tickFormatter={(m) => monthName(m, "short")} />
            <YAxis width={56} tick={{ fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} allowDecimals={metric === "amount"} tickFormatter={(v) => compact.format(v)} />
            <ChartTooltip content={({ active, payload }) => {
              const m = payload?.[0]?.payload as Month | undefined;
              return active && m ? (
                <div className="rounded-md border bg-popover px-3 py-2 text-popover-foreground shadow-md">
                  <p className="font-medium first-letter:uppercase">{monthName(m.month, "long")}</p>
                  <p>{money(m.amount_cents)}</p>
                  <p className="text-muted-foreground">{plural(m.orders, "pedido", "pedidos")}</p>
                </div>
              ) : null;
            }} />
            <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ChartContainer>
        <table className="sr-only">
          <caption>Vendas por mês</caption>
          <thead><tr><th>Mês</th><th>Receita</th><th>Pedidos</th></tr></thead>
          <tbody>{months.map((m) => <tr key={m.month}><td>{monthName(m.month, "long")}</td><td>{money(m.amount_cents)}</td><td>{number(m.orders)}</td></tr>)}</tbody>
        </table>
      </CardContent>
    </Card>
  );
}
