"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="grid justify-items-start gap-3 p-8">
      <h1 className="text-xl font-semibold">Não foi possível carregar</h1>
      <p className="text-sm text-muted-foreground">A API não respondeu como esperado.</p>
      <Button onClick={reset}>Tentar de novo</Button>
    </div>
  );
}
