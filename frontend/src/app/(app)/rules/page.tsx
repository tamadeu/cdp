import { saveRule } from "@/app/actions";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiGet, type Source } from "@/lib/api";
import { label } from "@/lib/format";

export default async function Rules() {
  const [sources, rules] = await Promise.all([
    apiGet<Source[]>("/v1/sources"), apiGet<Partial<Record<string, string[]>>>("/v1/field-rules"),
  ]);
  return (
    <>
      <PageTitle title="Regras" hint="Quando as fontes discordam, vale a de maior prioridade. Sem prioridade, vale o dado mais recente." />
      {sources.length === 0 && <p className="text-sm text-muted-foreground">Conecte uma fonte antes de definir regras.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {sources.length > 0 && ["name", "cpf", "email", "phone"].map((field) => (
          <Card key={field}>
            <CardHeader><CardTitle>{label(field)}</CardTitle></CardHeader>
            <CardContent>
              <form key={rules[field]?.join()} action={saveRule.bind(null, field)} className="grid gap-3">
                {sources.map((_, i) => (
                  <label key={i} className="grid gap-1 text-sm">
                    <span className="text-muted-foreground">{i + 1}ª prioridade</span>
                    <select name="source" defaultValue={rules[field]?.[i] ?? ""}
                      className="h-9 rounded-md border border-input bg-background px-2 text-base sm:text-sm">
                      <option value="">Mais recente</option>
                      {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </label>
                ))}
                <Button variant="outline" className="justify-self-start">Salvar</Button>
              </form>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
