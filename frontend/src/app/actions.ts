"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { SESSION_COOKIE, apiSend, request } from "@/lib/api";

export type FormState = { error?: string } | undefined;

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const key = text(form, "key");
  if (!/^cdp_[0-9a-f]{64}$/.test(key)) return { error: "Chave inválida." };
  const response = await request("/v1/me", key).catch(() => null);
  if (!response) return { error: "A API não respondeu. Tente de novo em instantes." };
  if (!response.ok) return { error: response.status === 401 ? "Chave inválida." : "Erro na API." };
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
  redirect("/sources");
}

export async function syncNow(id: string) {
  const error = await apiSend("POST", `/v1/sources/${encodeURIComponent(id)}/sync`);
  if (error) throw new Error(error);
  revalidatePath("/sources");
}

export async function decideReview(id: number, merge: boolean) {
  const error = await apiSend("POST", `/v1/reviews/${Number(id)}`, { merge });
  // Outra pessoa pode ter decidido antes; a lista atualizada mostra isso.
  if (error && error !== "não encontrado") throw new Error(error);
  revalidatePath("/reviews");
}

export async function saveRule(field: string, form: FormData) {
  const chosen = form.getAll("source").map(String).filter(Boolean);
  const error = await apiSend("PUT", "/v1/field-rules", { field, source_ids: [...new Set(chosen)] });
  if (error) throw new Error(error);
  revalidatePath("/rules");
}
