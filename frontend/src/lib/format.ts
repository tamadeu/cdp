const TIME_ZONE = "America/Sao_Paulo";

export const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE });

export const LABELS: Record<string, string> = {
  name: "Nome", cpf: "CPF", email: "E-mail", phone: "Telefone",
  vtex: "VTEX", guru: "Guru", sap_b1: "SAP", csv: "CSV",
  new: "Primeiro cadastro", manual: "União manual",
  order_created: "Pedido criado", order_paid: "Pedido pago", order_canceled: "Pedido cancelado",
  whatsapp: "WhatsApp", sms: "SMS", ads: "Anúncios",
};
export const label = (key: string) => LABELS[key] ?? key;

export function fieldValue(field: string, value: string) {
  if (field === "cpf") return value.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (field === "phone") return value.replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
  return value;
}

export const number = (n: number) => n.toLocaleString("pt-BR");
export const date = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { dateStyle: "short", timeZone: TIME_ZONE });
export const percent = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);
export const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

/** "2026-12" vira "dez" ou "dezembro de 2026". */
export function monthName(month: string, style: "short" | "long") {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 15));
  return style === "short"
    ? d.toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "")
    : d.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function initials(name?: string) {
  const parts = (name ?? "").split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
