import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

export const SESSION_COOKIE = "cdp_key";
const BASE = process.env.CDP_API_URL ?? "http://127.0.0.1:8080";

export type Fields = Partial<Record<string, string>>;
export type Source = {
  id: string; kind: string; name: string; next_run: string | null;
  last_run: { status: "running" | "succeeded" | "failed"; customers: number; orders: number; error: string | null; started_at: string } | null;
};
export type CustomerRow = { id: string; fields: Fields; sources: string[] };
export type Customer = {
  id: string;
  fields: { field: string; value: string; source: string; observed_at: string }[];
  consents: { channel: string; granted: boolean; origin: string; occurred_at: string }[];
  profiles: { id: string; source: string; external_id: string; rule: string; fields: Fields }[];
  totals: { orders: number; amount_cents: number };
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
