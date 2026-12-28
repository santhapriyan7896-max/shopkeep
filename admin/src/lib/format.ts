import type { Billing, Invite, Shop } from "./types";

export const num = (v: number) => v.toLocaleString("en-IN");
export const rupees = (v: number | null) => "₹" + num(v ?? 0);
export const plural = (k: number, word: string) => `${num(k)} ${word}${k === 1 ? "" : "s"}`;
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const utc = (ymd: string) => new Date(ymd + "T00:00:00Z");
/** "5 Jan", with the year when it isn't this one. */
export const day = (ymd: string | null, today: string) =>
  ymd ? utc(ymd).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC", ...(ymd.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) }) : "–";
export const longDay = (ymd: string) => utc(ymd).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const monthName = (ym: string) => utc(ym + "-01").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
export const daysUntil = (ymd: string, today: string) => Math.round((Date.parse(ymd) - Date.parse(today)) / 86_400_000);
export function inDays(ymd: string, today: string) {
  const d = daysUntil(ymd, today);
  return d === 0 ? "today" : d === 1 ? "tomorrow" : d === -1 ? "yesterday" : d > 0 ? `in ${d} days` : `${-d} days ago`;
}
export const when = (t: string) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const waLink = (phone: string, text = "") => `https://wa.me/${phone ? "91" + phone : ""}${text ? "?text=" + encodeURIComponent(text) : ""}`;
export const igLink = (handle: string) => `https://instagram.com/${encodeURIComponent(handle)}`;
export const igDmLink = (handle: string) => `https://ig.me/m/${encodeURIComponent(handle)}`;

export const STATUS: Record<Billing["status"], [string, "neutral" | "accent" | "success" | "warning" | "error"]> = {
  free: ["Not billed", "neutral"],
  trial: ["Trial", "accent"],
  active: ["Paid", "success"],
  due: ["Payment due", "warning"],
  stopped: ["Stopped: unpaid", "error"],
  paused: ["Paused by you", "error"],
};
export function dueLine(b: Billing, today: string) {
  if (!b.due_on || !b.stops_on) return "No payment date set";
  if (b.status === "trial") return `First payment ${day(b.due_on, today)} (${inDays(b.due_on, today)})`;
  if (b.status === "due") return `Was due ${day(b.due_on, today)}, stops ${day(b.stops_on, today)} (${inDays(b.stops_on, today)})`;
  if (b.status === "stopped") return `Was due ${day(b.due_on, today)}, stopped ${day(b.stops_on, today)}`;
  return `Next payment ${day(b.due_on, today)}`;
}
export const autopay = (s: Shop) => (s.subscription_id ? `AutoPay${s.subscription_status ? `: ${s.subscription_status}` : " linked"}` : "");
export const billingLine = (s: Shop, today: string) => [dueLine(s.billing, today), autopay(s)].filter(Boolean).join(" · ");
export const methodName = (m: string) => (m === "upi" ? "UPI" : m === "razorpay" ? "Razorpay AutoPay" : capital(m));

export function payMessage(s: Shop, today: string) {
  const b = s.billing;
  const price = b.price ? ` of ${rupees(b.price)}` : "";
  const due = day(b.due_on, today);
  if (b.status === "trial") return `Hi! Your Shopkeep free trial for ${s.name} ends on ${due}. To keep the assistant replying, the first payment${price} is due that day. Shall I send you the payment link?`;
  if (b.status === "stopped") return `Hi! The Shopkeep payment${price} for ${s.name} was due on ${due} and hasn't reached us, so the assistant has stopped replying. Your chats, orders and products are safe, and it starts again as soon as you pay. Shall I send you the payment link?`;
  if (b.status === "due") return `Hi! The Shopkeep payment${price} for ${s.name} was due on ${due}. The assistant stops replying on ${day(b.stops_on, today)} if it's still unpaid. Shall I send you the payment link?`;
  return "";
}
export const inviteMessage = (inv: Invite) =>
  [
    `Hi! Here's your Shopkeep invite${inv.shop_name ? ` for ${inv.shop_name}` : ""}:\n${inv.url}`,
    "It works once and is valid for 14 days. After you sign up, the setup walks you through connecting Instagram, adding products and payments.",
    inv.plan && "Your 14-day free trial starts when you sign up. After that, if a monthly payment is more than 3 days late, the assistant pauses until it's paid.",
    "Message me here if you get stuck.",
    "CoGe, Shopkeep",
  ].filter(Boolean).join("\n\n");
