import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

export const SESSION_COOKIE = "cdp_key";
const BASE = process.env.CDP_API_URL ?? "http://127.0.0.1:8080";

export type Fields = Partial<Record<string, string>>;
export type Me = { name: string; open_reviews: number };
export type Run = {
  id: number; status: "running" | "succeeded" | "failed"; customers: number; orders: number;
  error: string | null; started_at: string; finished_at: string | null;
};
export type Source = { id: string; kind: string; name: string; next_run: string | null; last_run: Run | null; runs: Run[] };
type Period = { orders: number; amount_cents: number; buyers: number };
export type Month = { month: string; orders: number; amount_cents: number };
export type Overview = {
  customers: number; profiles: number; multi_source: number; email_consent: number;
  completeness: Record<string, number>; last_30_days: Period; previous_30_days: Period; months: Month[];
};
export type CustomerRow = {
  id: string; fields: Fields; sources: string[];
  totals: { orders: number; amount_cents: number; last_order: string | null };
};
export type CustomerPage = { items: CustomerRow[]; total: number; page_size: number };
export type Customer = {
  id: string;
  fields: { field: string; value: string; source: string; observed_at: string }[];
  consents: { channel: string; granted: boolean; origin: string; occurred_at: string }[];
  profiles: { id: string; source: string; kind: string; external_id: string; rule: string; linked_at: string; fields: Fields }[];
  totals: { orders: number; amount_cents: number; first_order: string | null; last_order: string | null };
  events: { id: number; type: string; occurred_at: string; amount_cents: number | null; properties: { order_id?: string } }[];
};
export type Side = { id: string; fields: Fields };
export type Review = { id: number; customer: Side; candidate: Side };

export function request(path: string, key: string, init?: RequestInit) {
  return fetch(BASE + path, {
    ...init, cache: "no-store",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  });
}

async function call(path: string, init?: RequestInit) {
  const key = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!key) redirect("/login");
  const response = await request(path, key, init);
  if (response.status === 401) redirect("/login");
  return response;
}

export async function apiGet<T>(path: string): Promise<T> {
  const response = await call(path);
  if (response.status === 404 || response.status === 400) notFound();
  if (!response.ok) throw new Error(`API respondeu ${response.status}`);
  return response.json();
}

/** Devolve a mensagem de erro, ou null se deu certo. */
export async function apiSend(method: "POST" | "PUT", path: string, body: unknown = {}): Promise<string | null> {
  const response = await call(path, { method, body: JSON.stringify(body) });
  if (response.ok) return null;
  const data = await response.json().catch(() => null);
  return data?.error ?? `Erro ${response.status}`;
}

/** Usado pelo layout e pelas páginas; uma chamada só por carregamento. */
export const getMe = cache(() => apiGet<Me>("/v1/me"));
export const getSources = cache(() => apiGet<Source[]>("/v1/sources"));
