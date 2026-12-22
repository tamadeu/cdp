import { Badge } from "@/components/ui/badge";
import { label } from "@/lib/format";
import { cn } from "@/lib/utils";

export function SourceDot({ kind, className }: { kind: string; className?: string }) {
  return <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", className)} style={{ background: `var(--source-${kind})` }} />;
}

export function SourceTag({ kind, name }: { kind: string; name?: string }) {
  return <Badge variant="outline" className="gap-1.5 font-normal"><SourceDot kind={kind} />{name ?? label(kind)}</Badge>;
}
