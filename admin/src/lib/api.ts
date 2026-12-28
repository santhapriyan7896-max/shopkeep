import { api } from "./shared";
import type { Data, Lead, Payment, Plan, Shop } from "./types";

export async function loadAll(): Promise<Data> {
  const [s, a, p] = await Promise.all([
    api<{ shops: Shop[]; plans: Plan[]; today: string }>("/admin/shops"),
    api<{ applications: Lead[]; statuses: string[] }>("/admin/applications"),
    api<{ payments: Payment[]; webhook: Data["webhook"] }>("/admin/payments"),
  ]);
  return { today: s.today, shops: s.shops, plans: s.plans, leads: a.applications, statuses: a.statuses, payments: p.payments, webhook: p.webhook };
}
export const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body });
export const del = (path: string) => api(path, { method: "DELETE" });
