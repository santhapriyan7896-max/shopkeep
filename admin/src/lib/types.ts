// What the admin API sends. Dates named *_on, today and covers_until are "YYYY-MM-DD" in
// India time; the rest are timestamps.
export type BillingStatus = "free" | "trial" | "active" | "due" | "stopped" | "paused";
export interface Billing {
  status: BillingStatus;
  replies: boolean;
  due_on: string | null;
  stops_on: string | null;
  trial: boolean;
  plan_label: string | null;
  price: number | null;
}
export interface Shop {
  id: string;
  name: string;
  email: string | null;
  instagram: string | null;
  plan: string | null;
  bot_enabled: boolean;
  created_at: string;
  due_on: string | null;
  on_trial: boolean;
  paused_by_admin: boolean;
  subscription_id: string | null;
  subscription_status: string;
  admin_notes: string;
  whatsapp: string;
  last_customer_at: string | null;
  used: number;
  limit: number | null;
  billing: Billing;
}
export interface Plan { id: string; label: string; limit: number; price: number }
export interface Lead {
  id: string;
  shop_name: string;
  instagram: string;
  whatsapp: string;
  sells: string;
  dms_per_day: string;
  city: string;
  status: string;
  notes: string;
  next_on: string | null;
  source: string;
  created_at: string;
}
export interface Payment {
  id: string;
  shop_id: string | null;
  shop_name: string | null;
  amount: number;
  method: string;
  paid_on: string;
  covers_until: string | null;
  prev_due_on: string | null;
  ref: string | null;
  subscription_id: string | null;
  note: string;
}
export interface Invite {
  id: string;
  shop_name: string;
  plan: string | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  used_by_email: string | null;
  application: { id: string; instagram: string; whatsapp: string } | null;
  status: "open" | "used" | "expired";
  url: string | null;
}
export interface AiUsage {
  ai: { provider: string; model: string; via: string | null } | null;
  today: { requests: number; shops: number; demo: number; startup: number; errors: number; limit_hits: number };
  days: { day: string; requests: number; limit_hits: number }[];
}
export interface Data {
  today: string;
  shops: Shop[];
  plans: Plan[];
  leads: Lead[];
  statuses: string[];
  payments: Payment[];
  webhook: { url: string; secret: string };
}
