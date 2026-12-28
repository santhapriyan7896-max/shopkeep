// When a shop's Shopkeep fee is due, and when its assistant stops replying.
// Day 0 is the due date. Unpaid on day 3 → customers get no automatic replies until the
// shop pays. A shop without a due date isn't billed and never stops.

export const GRACE_DAYS = 3;
export const TRIAL_DAYS = 14;
export const PLANS = {
  founding: { label: "Founding", limit: 1000, price: 1499 },
  starter: { label: "Starter", limit: 1000, price: 1999 },
  growth: { label: "Growth", limit: 3000, price: 3999 },
};

export const indiaDate = (ms = Date.now()) => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
export const addDays = (ymd, n) => new Date(Date.parse(ymd) + n * 86400_000).toISOString().slice(0, 10);
// Jan 31 + 1 month = Feb 28 (not Mar 3).
export function addMonths(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

// status: free (not billed) | trial | active | due | stopped (unpaid) | paused (by an admin)
export function billingOf(shop, today = indiaDate()) {
  const plan = PLANS[shop.plan] || null;
  const due = shop.due_on || null;
  const stops = due ? addDays(due, GRACE_DAYS) : null;
  // AutoPay shops are charged during the due date itself, so don't call them late until
  // the day after, unless Razorpay already said the charge failed.
  const failed = ["pending", "halted", "cancelled"].includes(shop.subscription_status);
  const lateFrom = due && shop.subscription_id && !failed ? addDays(due, 1) : due;
  const status = shop.paused_by_admin ? "paused" : !due ? "free" : today >= stops ? "stopped" : today >= lateFrom ? "due" : shop.on_trial ? "trial" : "active";
  return { status, replies: status !== "stopped" && status !== "paused", due_on: due, stops_on: stops, trial: !!shop.on_trial, plan_label: plan ? plan.label : null, price: plan ? plan.price : null };
}

// The next due date after a payment. Normally the due date moves on by a month, so paying
// early or a day late loses nothing. After the assistant was stopped, the new month starts
// on the day they paid.
export function nextDue(shop, paidOn, months = 1) {
  if (!shop.due_on || paidOn >= addDays(shop.due_on, GRACE_DAYS)) return addMonths(paidOn, months);
  return addMonths(shop.due_on, months);
}
