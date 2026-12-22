const TIME_ZONE = "America/Sao_Paulo";

export const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE });

export const LABELS: Record<string, string> = {
  name: "Nome", cpf: "CPF", email: "E-mail", phone: "Telefone",
  vtex: "VTEX", guru: "Guru", sap_b1: "SAP", csv: "CSV",
  new: "primeiro cadastro", manual: "união manual",
  order_created: "Pedido criado", order_paid: "Pedido pago", order_canceled: "Pedido cancelado",
  whatsapp: "WhatsApp", sms: "SMS", ads: "Anúncios",
};
export const label = (key: string) => LABELS[key] ?? key;

export function fieldValue(field: string, value: string) {
  return field === "cpf" ? value.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : value;
}
