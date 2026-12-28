import { daysUntil } from "./format";
import type { Data, Lead, Payment, Shop } from "./types";

export type Todo =
  | { kind: "stopped" | "due" | "trial"; key: string; shop: Shop }
  | { kind: "unlinked"; key: string; payment: Payment }
  | { kind: "followup" | "applied"; key: string; lead: Lead };

/** Everything that needs the admin today, most urgent first. */
export function todos({ shops, payments, leads, today }: Data): Todo[] {
  const shop = (kind: "stopped" | "due" | "trial", list: Shop[]): Todo[] => list.map((s) => ({ kind, key: kind + s.id, shop: s }));
  const lead = (kind: "followup" | "applied", list: Lead[]): Todo[] => list.map((a) => ({ kind, key: kind + a.id, lead: a }));
  return [
    ...shop("stopped", shops.filter((s) => s.billing.status === "stopped")),
    ...shop("due", shops.filter((s) => s.billing.status === "due")),
    ...payments.filter((p) => !p.shop_id && p.subscription_id).map((p): Todo => ({ kind: "unlinked", key: p.id, payment: p })),
    ...shop("trial", shops.filter((s) => s.billing.status === "trial" && s.billing.due_on && daysUntil(s.billing.due_on, today) <= 3)),
    ...lead("followup", leads.filter((a) => a.next_on && a.next_on <= today)),
    ...lead("applied", leads.filter((a) => a.source === "website" && a.status === "new" && !a.next_on)),
  ];
}
