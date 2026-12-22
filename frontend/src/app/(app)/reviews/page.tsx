import { decideReview } from "@/app/actions";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { apiGet, type Review, type Side } from "@/lib/api";
import { fieldValue, label } from "@/lib/format";

function Person({ side }: { side: Side }) {
  return (
    <dl className="grid content-start gap-1 text-sm">
      {["name", "cpf", "email", "phone"].map((f) => (
        <div key={f} className="flex gap-2">
          <dt className="w-20 shrink-0 text-muted-foreground">{label(f)}</dt>
          <dd className="min-w-0 break-words">{side.fields[f] ? fieldValue(f, side.fields[f]) : "–"}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function Reviews() {
  const reviews = await apiGet<Review[]>("/v1/reviews");
  return (
    <>
      <PageTitle title="Revisões" hint="Cadastros com um dado em comum que o sistema não uniu por segurança. Decida se são a mesma pessoa." />
      {reviews.length === 0 && <p className="text-sm text-muted-foreground">Nada para revisar.</p>}
      {reviews.map((r) => (
        <Card key={r.id}>
          <CardContent className="grid gap-6 sm:grid-cols-2">
            <Person side={r.candidate} />
            <Person side={r.customer} />
          </CardContent>
          <CardFooter className="flex-wrap gap-2">
            <form action={decideReview.bind(null, r.id, false)}><Button variant="outline">São pessoas diferentes</Button></form>
            <form action={decideReview.bind(null, r.id, true)}><Button>É a mesma pessoa, unir</Button></form>
          </CardFooter>
        </Card>
      ))}
    </>
  );
}
