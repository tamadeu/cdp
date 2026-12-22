"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { SESSION_COOKIE, apiGet, apiSend, request, type CustomerPage } from "@/lib/api";

export type FormState = { error?: string; ok?: boolean } | undefined;

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const key = text(form, "key");
  if (!key.startsWith("cdp_")) {
    return { error: "Essa não é a chave de acesso. Ela começa com cdp_ e aparece ao criar a empresa." };
  }
  if (!/^cdp_[0-9a-f]{64}$/.test(key)) return { error: "A chave está incompleta. Copie todos os 68 caracteres." };
  const response = await request("/v1/me", key).catch(() => null);
  if (!response) return { error: "A API não respondeu. Tente de novo em instantes." };
  if (!response.ok) return { error: response.status === 401 ? "Nenhuma empresa usa essa chave." : "Erro na API." };
  (await cookies()).set(SESSION_COOKIE, key, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7,
  });
  redirect("/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function createVtexSource(_: FormState, form: FormData): Promise<FormState> {
  const start = text(form, "start_date");
  const error = await apiSend("POST", "/v1/sources", {
    name: text(form, "name"), account: text(form, "account").toLowerCase(),
    app_key: text(form, "app_key"), app_token: text(form, "app_token"),
    start_date: start ? `${start}T00:00:00-03:00` : null,
  });
  if (error) return { error };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function syncNow(id: string): Promise<FormState> {
  const error = await apiSend("POST", `/v1/sources/${encodeURIComponent(id)}/sync`);
  if (error) return { error };
  revalidatePath("/sources");
  return { ok: true };
}

export async function decideReview(id: number, merge: boolean): Promise<FormState> {
  const error = await apiSend("POST", `/v1/reviews/${Number(id)}`, { merge });
  revalidatePath("/", "layout");
  if (error === "não encontrado") return { error: "Essa revisão já foi decidida." };
  return error ? { error } : { ok: true };
}

export async function saveRule(field: string, sourceIds: string[]): Promise<FormState> {
  const error = await apiSend("PUT", "/v1/field-rules", { field, source_ids: sourceIds });
  if (error) return { error };
  revalidatePath("/rules");
  return { ok: true };
}

export async function searchCustomers(q: string) {
  const term = q.trim();
  if (term.length < 2) return [];
  const { items } = await apiGet<CustomerPage>(`/v1/customers?${new URLSearchParams({ q: term })}`);
  return items.slice(0, 6).map((c) => ({ id: c.id, name: c.fields.name ?? "Sem nome", email: c.fields.email ?? "" }));
}
