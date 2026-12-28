// Shopkeep's own side: the admin panel's API for leads, shops and payments, the webhook
// for Shopkeep's monthly fees (Razorpay Subscriptions), and the alerts shops get about them.
// Only accounts in ADMIN_EMAILS reach api(); src/app.mjs checks that first.

import { createHmac } from "node:crypto";
import * as repo from "./repo.mjs";
import { PLANS, addDays, billingOf, indiaDate, isDate } from "./billing.mjs";
import { hmacMatches } from "./crypto.mjs";

const fail = (status, message) => Object.assign(new Error(message), { status });
const UUID = "([0-9a-f-]{36})";
const clean = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const rupees = (n) => "₹" + Number(n).toLocaleString("en-IN");
const nice = (ymd) => new Date(ymd + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export const cleanHandle = (v) => clean(v, 200).replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "").toLowerCase();
export function cleanPhone(v) {
  let p = String(v ?? "").replace(/\D/g, "");
  if (p.length === 12 && p.startsWith("91")) p = p.slice(2);
  if (p.length === 11 && p.startsWith("0")) p = p.slice(1);
  return p;
}
const HANDLE = /^[a-z0-9._]{1,30}$/;
const PHONE = /^[6-9]\d{9}$/;

export function makeAdmin({ db, config, publicUrl, emit, log }) {
  const webhookSecret = "sk_" + createHmac("sha256", String(config.appSecret)).update("shopkeep-billing-webhook").digest("base64url").slice(0, 24);

  const date = (v, label) => {
    if (v === null || v === "") return null;
    if (!isDate(v)) throw fail(400, `${label} isn't a valid date`);
    return v;
  };
  const phone = (v) => {
    const p = cleanPhone(v);
    if (p && !PHONE.test(p)) throw fail(400, "Enter a 10-digit WhatsApp number, or leave it empty");
    return p;
  };

  // Only the fields that were sent, checked.
  function leadFields(b) {
    const f = {};
    if ("status" in b) {
      if (!repo.APPLICATION_STATUSES.includes(b.status)) throw fail(400, "Unknown status");
      f.status = b.status;
    }
    if ("shop_name" in b && !(f.shop_name = clean(b.shop_name, 80))) throw fail(400, "Enter the shop's name");
    if ("instagram" in b && !HANDLE.test((f.instagram = cleanHandle(b.instagram)))) throw fail(400, "Enter the shop's Instagram handle, like @yourshop");
    if ("whatsapp" in b) f.whatsapp = phone(b.whatsapp);
    if ("sells" in b) f.sells = clean(b.sells, 120);
    if ("city" in b) f.city = clean(b.city, 60);
    if ("notes" in b) f.notes = String(b.notes ?? "").trim().slice(0, 4000);
    if ("next_on" in b) f.next_on = date(b.next_on, "Follow-up date");
    return f;
  }
  const newLead = (b, source) => ({ whatsapp: "", sells: "", city: "", status: "new", notes: "", next_on: null, ...leadFields({ ...b, shop_name: b.shop_name, instagram: b.instagram }), source });
  const sameHandle = (err) => (err.code === "23505" ? fail(409, "Already in use on another entry") : err);

  // Returns the JSON to send, or undefined when the path isn't one of these.
  async function api({ path, method, body }) {
    let m;
    // leads
    if (path === "/admin/applications" && method === "GET") return { applications: await repo.listApplications(db), statuses: repo.APPLICATION_STATUSES };
    if (path === "/admin/applications" && method === "POST") {
      if (!(await repo.addApplications(db, [newLead(await body(), "added")]))) throw fail(409, "This Instagram handle is already in your leads");
      return { ok: true };
    }
    if (path === "/admin/applications/import" && method === "POST") {
      const rows = (await body()).leads;
      if (!Array.isArray(rows) || !rows.length) throw fail(400, "No leads in the sheet");
      if (rows.length > 500) throw fail(400, "Import up to 500 leads at a time");
      const good = [];
      const problems = [];
      rows.forEach((r, i) => {
        try {
          good.push(newLead(r || {}, "list"));
        } catch (err) {
          problems.push(`${clean(r && r.shop_name, 60) || `Row ${i + 2}`}: ${err.message}`);
        }
      });
      const added = await repo.addApplications(db, good);
      return { added, already: good.length - added, problems };
    }
    if ((m = path.match(new RegExp(`^/admin/applications/${UUID}$`))) && method === "POST") {
      const fields = leadFields(await body());
      if (!Object.keys(fields).length) throw fail(400, "Nothing to save");
      const row = await repo.updateApplication(db, m[1], fields).catch((err) => { throw sameHandle(err); });
      if (!row) throw fail(404, "Not found");
      return { application: row };
    }
    if (m && method === "DELETE") {
      if (!(await repo.deleteApplication(db, m[1]))) throw fail(404, "Not found");
      return { ok: true };
    }

    // shops
    if (path === "/admin/shops" && method === "GET")
      return { shops: await repo.listShopsWithUsage(db), plans: Object.entries(PLANS).map(([id, p]) => ({ id, ...p })), today: indiaDate() };
    if ((m = path.match(new RegExp(`^/admin/shops/${UUID}(/plan)?$`))) && method === "POST") {
      const b = await body();
      const f = {};
      if ("plan" in b) {
        f.plan = b.plan ? String(b.plan) : null;
        if (f.plan && !Object.hasOwn(PLANS, f.plan)) throw fail(400, "Unknown plan");
      }
      if (!m[2]) {
        if ("due_on" in b) f.due_on = date(b.due_on, "Payment date");
        if ("on_trial" in b) f.on_trial = !!b.on_trial;
        if ("paused_by_admin" in b) f.paused_by_admin = !!b.paused_by_admin;
        if ("admin_notes" in b) f.admin_notes = String(b.admin_notes ?? "").trim().slice(0, 4000);
        if ("owner_whatsapp" in b) f.owner_whatsapp = phone(b.owner_whatsapp);
        if ("subscription_id" in b) {
          f.subscription_id = clean(b.subscription_id, 60) || null;
          if (f.subscription_id && !/^sub_\w+$/.test(f.subscription_id)) throw fail(400, "A Razorpay subscription ID starts with sub_");
          const now = await repo.getShop(db, m[1]);
          if (now && now.subscription_id !== f.subscription_id) f.subscription_status = "";
        }
      }
      if (!Object.keys(f).length) throw fail(400, "Nothing to save");
      const row = await repo.updateShopAdmin(db, m[1], f).catch((err) => { throw sameHandle(err); });
      if (!row) throw fail(404, "Not found");
      emit(m[1], "settings");
      return { shop: { id: row.id, plan: row.plan, billing: billingOf(row) } };
    }

    // payments
    if (path === "/admin/payments" && method === "GET")
      return { payments: await repo.listBillingPayments(db), webhook: { url: `${publicUrl}/webhooks/billing`, secret: webhookSecret }, today: indiaDate() };
    if ((m = path.match(new RegExp(`^/admin/shops/${UUID}/payments$`))) && method === "POST") {
      const b = await body();
      const amount = Math.round(Number(b.amount));
      if (!(amount > 0 && amount < 1_000_000)) throw fail(400, "Enter the amount in rupees");
      const paidOn = date(b.paid_on || indiaDate(), "Payment date");
      if (paidOn > indiaDate()) throw fail(400, "The payment date is in the future");
      const coversUntil = date(b.covers_until ?? null, "Next payment date");
      if (coversUntil && coversUntil <= paidOn) throw fail(400, "The next payment date must be after the payment");
      const method_ = ["upi", "bank", "cash", "razorpay link", "other"].includes(b.method) ? b.method : "upi";
      const r = await repo.recordPayment(db, { shopId: m[1], amount, method: method_, paidOn, coversUntil, note: clean(b.note, 300) });
      await paid(r, amount);
      return { shop: { id: m[1], billing: billingOf(r.shop) } };
    }
    if ((m = path.match(new RegExp(`^/admin/payments/${UUID}/shop$`))) && method === "POST") {
      const p = await repo.getBillingPayment(db, m[1]);
      if (!p) throw fail(404, "Not found");
      if (p.shop_id) throw fail(409, "This payment already belongs to a shop");
      const shopId = String((await body()).shop_id || "");
      if (!new RegExp(`^${UUID}$`).test(shopId)) throw fail(400, "Choose a shop");
      const r = await repo.assignPayment(db, p, shopId).catch((err) => { throw sameHandle(err); });
      await paid(r, p.amount);
      return { shop: { id: shopId, billing: billingOf(r.shop) } };
    }
    if ((m = path.match(new RegExp(`^/admin/payments/${UUID}$`))) && method === "DELETE") {
      const p = await repo.getBillingPayment(db, m[1]);
      if (!p) throw fail(404, "Not found");
      if (p.ref) throw fail(400, "Razorpay reported this payment, so it can't be removed here");
      await repo.deletePayment(db, p);
      if (p.shop_id) emit(p.shop_id, "settings");
      return { ok: true };
    }
  }

  // Tell the shop its payment arrived, and that replies are back if they had stopped.
  async function paid({ before, shop }, amount) {
    const was = billingOf(before);
    const now = billingOf(shop);
    await repo.addAlert(db, shop.id, {
      kind: "system",
      title: `Shopkeep payment received: ${rupees(amount)}`,
      body: `${was.status === "stopped" && now.replies ? "Your assistant is replying again. " : ""}Next payment: ${nice(shop.due_on)}.`,
    });
    emit(shop.id, "alert");
    emit(shop.id, "settings");
  }

  // Razorpay Subscriptions → our fees. Signed with webhookSecret. Returns an HTTP status.
  async function webhook(raw, signature) {
    if (!hmacMatches(raw, webhookSecret, signature)) return 400;
    const body = JSON.parse(raw.toString("utf8"));
    const entity = (k) => body.payload && body.payload[k] && body.payload[k].entity;
    const sub = entity("subscription");
    if (!/^subscription\./.test(body.event || "") || !sub || !sub.id) return 200;
    const shop = await repo.shopBySubscription(db, sub.id);
    if (body.event === "subscription.charged") {
      const pay = entity("payment") || {};
      const r = await repo.recordPayment(db, {
        shopId: shop ? shop.id : null,
        amount: Math.round((pay.amount || 0) / 100),
        method: "razorpay",
        paidOn: indiaDate(pay.created_at ? pay.created_at * 1000 : undefined),
        coversUntil: sub.current_end ? indiaDate(sub.current_end * 1000) : null,
        ref: pay.id || `${sub.id}:${sub.paid_count}`,
        subscriptionId: sub.id,
        note: shop ? "" : [pay.contact, pay.email].filter(Boolean).join(" · ").slice(0, 200),
      });
      if (!r) return 200; // the same payment again
      log.log(`Billing: ${sub.id} charged${shop ? ` (${shop.name})` : ", not linked to a shop yet"}`);
      if (shop) await paid(r, Math.round((pay.amount || 0) / 100));
    }
    if (shop && sub.status) {
      await repo.updateShopAdmin(db, shop.id, { subscription_status: String(sub.status).slice(0, 20) });
      emit(shop.id, "settings");
      if (sub.status !== "active") log.log(`Billing: ${shop.name} subscription is ${sub.status}`);
    }
    return 200;
  }

  // Hourly: one alert per due date when a trial is ending, a payment is late, or replies stopped.
  async function checkBilling(today = indiaDate()) {
    for (const s of await repo.billedShops(db)) {
      const b = billingOf(s, today);
      const kind = b.status === "stopped" ? "stopped" : b.status === "due" ? "due" : b.status === "trial" && today >= addDays(b.due_on, -3) ? "soon" : null;
      if (!kind || !(await repo.markBillingAlert(db, s.id, b.due_on, kind))) continue;
      const price = b.price ? ` of ${rupees(b.price)}` : "";
      const [title, text] = {
        soon: [`Your free trial ends on ${nice(b.due_on)}`, `To keep the assistant replying, pay the first month${price} by then.`],
        due: ["Your Shopkeep payment is due", `The payment${price} was due on ${nice(b.due_on)}. Without it, the assistant stops replying on ${nice(b.stops_on)}.`],
        stopped: ["Your assistant has stopped replying", `The payment${price} due on ${nice(b.due_on)} hasn't arrived. You can still read chats and reply yourself. It starts again as soon as you pay.`],
      }[kind];
      await repo.addAlert(db, s.id, { kind: "system", title, body: text });
      log.log(`Billing: ${s.name} ${kind} (due ${b.due_on})`);
      emit(s.id, "alert");
      emit(s.id, "settings");
    }
  }

  return { api, webhook, checkBilling };
}
