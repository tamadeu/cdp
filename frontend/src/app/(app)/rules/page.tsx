import type { Metadata } from "next";
import Link from "next/link";
import { SlidersHorizontalIcon } from "lucide-react";
import { Page } from "@/components/page";
import { RulesTable } from "@/components/rules-table";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { apiGet, getSources } from "@/lib/api";

export const metadata: Metadata = { title: "Regras" };

export default async function Rules() {
  const [sources, rules] = await Promise.all([getSources(), apiGet<Partial<Record<string, string[]>>>("/v1/field-rules")]);
  return (
    <Page title="Regras" description="Quando as fontes discordam, vale a primeira opção que tiver o dado. As mudanças são salvas na hora e valem para todos os clientes.">
      {sources.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><SlidersHorizontalIcon /></EmptyMedia>
            <EmptyTitle>Conecte uma fonte primeiro</EmptyTitle>
            <EmptyDescription>As regras escolhem entre as fontes conectadas.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent><Button asChild><Link href="/sources">Ir para Fontes</Link></Button></EmptyContent>
        </Empty>
      ) : <Card className="overflow-hidden py-0"><RulesTable sources={sources} rules={rules} /></Card>}
    </Page>
  );
}
