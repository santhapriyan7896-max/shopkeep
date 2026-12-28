// Calls to the owner API (src/app.mjs). The login is a cookie, so there is no token here.
export type Settings = {
  handle: string; about: string; location: string; address: string; phone: string; staff_hours: string;
  delivery_fee: number; free_delivery_above: number; cod_fee: number; delivery_time: string;
  payments: { upi: boolean; cod: boolean };
  returns_policy: string; offers: string; faq: string; bulk_orders: string; upi_id: string; holding_message: string;
  human_pause_hours: number; debounce_seconds: number;
};
export type Shop = {
  id: string; name: string; order_prefix: string; bot_enabled: boolean; settings: Settings;
  logo_url: string | null;
  billing: { status: "free" | "trial" | "active" | "due" | "stopped" | "paused"; replies: boolean; due_on: string | null; stops_on: string | null; price: number | null };
  instagram: { connected: boolean; username?: string; expires_at?: string | null; needs_account_id?: boolean };
  payments: { key_id: string; test_mode: boolean } | null;
  urls: { razorpay_webhook: string; razorpay_webhook_secret: string };
};
export type Me = {
  user: { name: string | null; email: string; is_admin: boolean; google: boolean; has_password: boolean };
  shop: Shop;
  ai: { provider: string; model: string } | null;
  instagram_available: boolean;
  instagram_mode: string;
};
export type Stats = {
  orders_24h: number; revenue_24h: number; to_review: number; needs_human: number; new_leads: number; products: number;
  usage: { used: number; limit: number | null; plan_label?: string } | null;
};
export type Analytics = {
  days: number; sales: number; orders: number; customers: number;
  before: { sales: number; orders: number }; // the same number of days before these
  daily: { day: string; sales: number; orders: number }[]; // oldest first
  products: { name: string; sold: number; sales: number }[];
};
export type Alert = { id: string; title: string; body: string | null; read: boolean; created_at: string; conversation_id: string | null; order_id: string | null };
export type Product = {
  id: string; name: string; category: string | null; description: string | null; active: boolean;
  prices: Record<string, number>; sizes: Record<string, number>;
  stock: number | null; // units left when there are no sizes; null = not counted
  personalization_price: number | null; keywords: string[]; post_urls: string[];
  photos: string[]; // ids, see lib/photos.ts
};
export type Conversation = {
  id: string; channel: string; customer_name: string | null; username: string | null; needs_human: boolean; unread: number;
  last_message_at: string; last_sender: string; last_text: string | null; bot_paused_until: string | null; last_customer_message_at: string | null;
};
export type Message = {
  id: string; sender: "customer" | "bot" | "staff"; text: string | null; created_at: string;
  attachments: { type: string; title?: string; url?: string }[] | null;
};
export type OrderStatus = "awaiting_payment" | "review" | "paid" | "confirmed" | "shipped" | "delivered" | "cancelled";
export type Order = {
  id: string; number: string; status: OrderStatus; payment: string; created_at: string;
  customer_name: string; phone: string; address: string; pincode: string;
  product_name: string; version: string | null; size: string | null; quantity: number; personalization: string | null;
  item_total: number; delivery_fee: number; cod_fee: number; total: number;
  payment_link_url: string | null; payment_id: string | null; tracking: string | null; conversation_id: string | null;
  checks: { flags?: string[] } | null; history: { at: string; text: string }[] | null;
};
export type Lead = {
  id: string; status: string; created_at: string; conversation_id: string | null;
  data: { summary?: string; quantity?: number | string; deadline?: string; details?: string; contact_name?: string; phone?: string };
};
export type Plan = { id: string; label: string; limit: number };
export type Invite = {
  id: string; shop_name: string; plan: string | null; created_at: string; expires_at: string; used_at: string | null;
  used_by_email: string | null; status: "open" | "used" | "expired"; url: string | null;
  application: { id: string; instagram: string; whatsapp: string } | null;
};

export const SIGN_IN = "Please sign in";
let onSignedOut = () => {};
export const whenSignedOut = (fn: () => void) => void (onSignedOut = fn);

export async function api<T = unknown>(path: string, { method = "GET", body }: { method?: string; body?: unknown } = {}): Promise<T> {
  const write = method !== "GET";
  const r = await fetch("/api/v1" + path, {
    method,
    headers: write ? { "Content-Type": "application/json" } : {},
    body: write ? JSON.stringify(body ?? {}) : undefined,
    credentials: "same-origin",
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith("/auth/")) {
    onSignedOut();
    throw new Error(SIGN_IN);
  }
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data as T;
}

// Where shop owners reach Shopkeep's team.
export const SUPPORT_WHATSAPP = "https://wa.me/917845430208";
export const SUPPORT_EMAIL = "cogepvt@gmail.com";
