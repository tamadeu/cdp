import { createVtexSource } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { PageTitle } from "@/components/page-title";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const FIELDS = [
  { name: "name", label: "Nome da fonte", placeholder: "Loja principal", required: true },
  { name: "account", label: "Conta VTEX", placeholder: "minhaloja", required: true },
  { name: "app_key", label: "App Key", required: true, autoComplete: "off" },
  { name: "app_token", label: "App Token", type: "password", required: true, autoComplete: "new-password" },
  { name: "start_date", label: "Importar pedidos desde (padrão: 2 anos atrás)", type: "date" },
];

export default function NewSource() {
  return (
    <>
      <PageTitle title="Conectar VTEX" hint="A chave precisa de leitura em pedidos (OMS) e no Master Data. Ela é testada antes de salvar e fica cifrada no banco." />
      <div className="max-w-md">
        <ActionForm action={createVtexSource} submit="Testar e conectar">
          {FIELDS.map(({ label, ...input }) => (
            <div key={input.name} className="grid gap-2">
              <Label htmlFor={input.name}>{label}</Label>
              <Input id={input.name} {...input} />
            </div>
          ))}
        </ActionForm>
      </div>
    </>
  );
}
