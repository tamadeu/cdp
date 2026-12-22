import { CircleAlertIcon, CircleCheckIcon, ClockIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import type { Run } from "@/lib/api";

export function SyncStatus({ run }: { run: Run | null }) {
  if (!run) return <Badge variant="outline"><ClockIcon />Na fila</Badge>;
  if (run.status === "running") return <Badge variant="secondary"><Spinner />Sincronizando</Badge>;
  if (run.status === "failed") return <Badge variant="destructive"><CircleAlertIcon />Falhou</Badge>;
  return <Badge variant="secondary"><CircleCheckIcon />Em dia</Badge>;
}
