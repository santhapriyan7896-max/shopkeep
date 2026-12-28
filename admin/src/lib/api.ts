import type { Data, Lead, Payment, Plan, Shop } from "./types";

export class SignedOut extends Error {}

type Method = "GET" | "POST" | "DELETE";
export async function api<T = unknown>(path: string, method: Method = "GET", body: unknown = {}): Promise<T> {
  const r = await fetch("/api/v1" + path, {
    method,
    credentials: "same-origin",
    ...(method === "GET" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith("/auth/")) throw new SignedOut("Please sign in");
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data as T;
}

export async function loadAll(): Promise<Data> {
  const [s, a, p] = await Promise.all([
    api<{ shops: Shop[]; plans: Plan[]; today: string }>("/admin/shops"),
    api<{ applications: Lead[]; statuses: string[] }>("/admin/applications"),
    api<{ payments: Payment[]; webhook: Data["webhook"] }>("/admin/payments"),
  ]);
  return { today: s.today, shops: s.shops, plans: s.plans, leads: a.applications, statuses: a.statuses, payments: p.payments, webhook: p.webhook };
}
