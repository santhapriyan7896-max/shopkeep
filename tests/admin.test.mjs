// Admin panel: billing dates, the day-3 stop, payments, the billing webhook, leads,
// and the panel's own address.
//
//   npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHmac } from "node:crypto";
import { openDb } from "../src/db.mjs";
import { createApp } from "../src/app.mjs";
import { makeCrypto } from "../src/crypto.mjs";
import * as repo from "../src/repo.mjs";
import { addDays, addMonths, billingOf, indiaDate, isDate, nextDue } from "../src/billing.mjs";
import { adminRoute, parseAdminUrl } from "../src/admin-host.mjs";
import fs from "node:fs";
import { builtStamp, sourceStamp } from "../admin/stamp.mjs";

const SECRET = "b".repeat(40);
const IG = "17841400000000077";
const today = indiaDate();
const sent = [];
let aiCalls = 0;
let server, base, db, app, admin, owner, shopId;

async function fakeFetch(url, opts = {}) {
  if (String(url).includes("/messages")) sent.push(JSON.parse(opts.body));
  return new Response(JSON.stringify({ name: "Kavya", username: "kavya", message_id: "m" + sent.length }), { status: 200, headers: { "Content-Type": "application/json" } });
}
const ai = {
  provider: "fake",
  model: "fake",
  async run() {
    aiCalls++;
    return { texts: ["Vanakkam!"] };
  },
};

let ipSeq = 0;
function client() {
  let cookie = "";
  const ip = `10.1.0.${++ipSeq}`;
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { Cookie: cookie, "X-Forwarded-For": ip, ...(method !== "GET" ? { "Content-Type": "application/json" } : {}) }, body: method !== "GET" ? JSON.stringify(body || {}) : undefined });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  return { get: (p) => call("GET", "/api/v1" + p), post: (p, b) => call("POST", "/api/v1" + p, b), del: (p) => call("DELETE", "/api/v1" + p) };
}

before(async () => {
  db = await openDb();
  app = createApp({
    db, ai, fetchImpl: fakeFetch, debounceOverrideMs: 0,
    log: { error() {}, warn() {}, log() {} },
    config: { appSecret: SECRET, publicUrl: "https://shop.test", adminUrl: "https://admin.shop.test/", igMode: "instagram", igAppId: "1", igAppSecret: "ig-secret", igVerifyToken: "v", adminEmails: "admin@coge.test", jobs: false },
  });
  server = http.createServer(async (req, res) => {
    if (!(await app.handle(req, res, new URL(req.url, "http://x")))) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = client();
  await admin.post("/auth/signup", { email: "admin@coge.test", password: "admin password", shop_name: "CoGe" });
});
after(async () => {
  app.close();
  server.close();
  await db.close();
});

let mid = 0;
async function dm(text) {
  const raw = JSON.stringify({ object: "instagram", entry: [{ id: IG, time: Date.now(), messaging: [{ sender: { id: "555" }, recipient: { id: IG }, timestamp: Date.now(), message: { mid: "in" + ++mid, text } }] }] });
  await fetch(base + "/webhooks/instagram", { method: "POST", headers: { "X-Hub-Signature-256": "sha256=" + createHmac("sha256", "ig-secret").update(raw).digest("hex") }, body: raw });
  for (let i = 0; i < 100; i++) {
    if (await db.one("select 1 as ok from messages where text = $1", [text])) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  await new Promise((r) => setTimeout(r, 80));
  await app.inbox.idle();
}
const billing = async () => (await owner.get("/me")).data.shop.billing;
const setShop = (b) => admin.post(`/admin/shops/${shopId}`, b);

test("dates: India time, month ends, bad dates", () => {
  assert.equal(indiaDate(Date.parse("2027-01-04T18:29:00Z")), "2027-01-04");
  assert.equal(indiaDate(Date.parse("2027-01-04T18:31:00Z")), "2027-01-05");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2026-12-15", 1), "2027-01-15");
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.ok(isDate("2027-02-28") && !isDate("2027-02-30") && !isDate("soon") && !isDate(null));
});

test("replies stop on day 3, not before; unbilled shops never stop", () => {
  const s = { plan: "founding", due_on: "2027-01-10" };
  const at = (d, extra) => billingOf({ ...s, ...extra }, d);
  assert.equal(at("2027-01-09").status, "active");
  assert.equal(at("2027-01-09", { on_trial: true }).status, "trial");
  for (const d of ["2027-01-10", "2027-01-11", "2027-01-12"]) assert.deepEqual([at(d).status, at(d).replies], ["due", true], d);
  assert.deepEqual([at("2027-01-13").status, at("2027-01-13").replies, at("2027-01-13").stops_on], ["stopped", false, "2027-01-13"]);
  assert.deepEqual([at("2030-01-01", { due_on: null }).status, at("2030-01-01", { due_on: null }).replies], ["free", true]);
  assert.equal(at("2027-01-01", { paused_by_admin: true }).replies, false);
  // AutoPay is charged during the due date: not late that day, unless Razorpay says it failed.
  assert.equal(at("2027-01-10", { subscription_id: "sub_1" }).status, "active");
  assert.equal(at("2027-01-10", { subscription_id: "sub_1", subscription_status: "pending" }).status, "due");
  assert.equal(at("2027-01-13", { subscription_id: "sub_1" }).status, "stopped");
});

test("next due date: paying early or late loses nothing; after a stop it starts from the payment", () => {
  assert.equal(nextDue({ due_on: "2027-01-10" }, "2027-01-08"), "2027-02-10");
  assert.equal(nextDue({ due_on: "2027-01-10" }, "2027-01-12"), "2027-02-10");
  assert.equal(nextDue({ due_on: "2027-01-10" }, "2027-01-20"), "2027-02-20");
  assert.equal(nextDue({ due_on: null }, "2027-01-20"), "2027-02-20");
});

test("an invite with a plan starts a 14-day trial; without one the shop isn't billed", async () => {
  const lead = await admin.post("/admin/applications", { shop_name: "Kovai Kicks", instagram: "https://instagram.com/Kovai.Kicks/", whatsapp: "+91 98765 43210" });
  assert.equal(lead.status, 200);
  const app1 = (await admin.get("/admin/applications")).data.applications.find((a) => a.instagram === "kovai.kicks");
  assert.equal(app1.whatsapp, "9876543210");
  const inv = (await admin.post("/admin/invites", { application_id: app1.id, plan: "founding" })).data.invite;
  owner = client();
  assert.equal((await owner.post("/auth/signup", { email: "kicks@shop.test", password: "owner password", shop_name: "Kovai Kicks", invite: inv.url.split("#join=")[1] })).status, 200);
  const me = (await owner.get("/me")).data;
  shopId = me.shop.id;
  assert.deepEqual([me.shop.billing.status, me.shop.billing.due_on, me.shop.billing.price], ["trial", addDays(today, 14), 1499]);
  assert.equal(me.user.admin_url, undefined, "owners aren't told where the panel is");
  assert.equal((await admin.get("/me")).data.user.admin_url, "https://admin.shop.test/");
  assert.equal((await admin.get("/me")).data.shop.billing.status, "free");
  assert.equal((await admin.get("/admin/shops")).data.shops.find((s) => s.id === shopId).whatsapp, "9876543210", "the owner's number comes from the lead");
  await repo.saveInstagram(db, shopId, { igUserId: IG, username: "kovai.kicks", tokenEnc: makeCrypto(SECRET).encrypt("tok"), expiresAt: null });
  await db.query("update shops set bot_enabled = true where id = $1", [shopId]);
});

test("owners and strangers can't use any admin route", async () => {
  const id = "00000000-0000-0000-0000-000000000000";
  for (const [m, p] of [["get", "/admin/shops"], ["get", "/admin/payments"], ["get", "/admin/applications"], ["get", "/admin/invites"], ["get", "/admin/ai-usage"], ["post", "/admin/applications"], ["post", "/admin/applications/import"], ["post", `/admin/applications/${id}`], ["del", `/admin/applications/${id}`], ["post", `/admin/shops/${shopId}`], ["post", `/admin/shops/${shopId}/plan`], ["post", `/admin/shops/${shopId}/payments`], ["post", `/admin/payments/${id}/shop`], ["del", `/admin/payments/${id}`], ["post", "/admin/reset-link"]]) {
    assert.equal((await owner[m](p)).status, 403, `owner ${m} ${p}`);
    assert.equal((await client()[m](p)).status, 401, `stranger ${m} ${p}`);
  }
});

test("unpaid on day 3: customers get no reply, the shop is told once; paying turns it back on", async () => {
  await setShop({ due_on: addDays(today, -2) });
  await dm("hi on day 2");
  assert.equal(sent.length, 1, "still replying on day 2");

  await setShop({ due_on: addDays(today, -3) });
  assert.equal((await billing()).status, "stopped");
  const calls = aiCalls;
  await dm("hi on day 3");
  assert.equal(sent.length, 1, "no reply on day 3");
  assert.equal(aiCalls, calls, "and no AI request spent");
  assert.ok(await db.one("select 1 as ok from messages where text = 'hi on day 3'"), "the message still reaches the inbox");

  await app.checkBilling();
  await app.checkBilling();
  const stopped = (await db.query("select title from alerts where shop_id = $1", [shopId])).filter((a) => /stopped replying/.test(a.title));
  assert.equal(stopped.length, 1, "one alert, not one per check");

  assert.equal((await admin.post(`/admin/shops/${shopId}/payments`, { amount: 0 })).status, 400);
  assert.equal((await admin.post(`/admin/shops/${shopId}/payments`, { amount: 1499, paid_on: addDays(today, 1) })).status, 400);
  const r = await admin.post(`/admin/shops/${shopId}/payments`, { amount: 1499, method: "upi", paid_on: today });
  assert.deepEqual([r.data.shop.billing.status, r.data.shop.billing.due_on], ["active", addMonths(today, 1)]);
  await dm("hi after paying");
  assert.equal(sent.length, 2, "replying again");
  assert.equal((await admin.get("/admin/applications")).data.applications.find((a) => a.instagram === "kovai.kicks").status, "paying");
});

test("a payment recorded by mistake can be removed and the due date goes back", async () => {
  await setShop({ due_on: addDays(today, 5) });
  await admin.post(`/admin/shops/${shopId}/payments`, { amount: 100, method: "cash" });
  assert.equal((await billing()).due_on, addMonths(addDays(today, 5), 1));
  const p = (await admin.get("/admin/payments")).data.payments.find((x) => x.amount === 100);
  assert.equal((await admin.del(`/admin/payments/${p.id}`)).status, 200);
  assert.equal((await billing()).due_on, addDays(today, 5));
});

test("pausing by hand stops replies; bad input is refused", async () => {
  await setShop({ paused_by_admin: true });
  const n = sent.length;
  await dm("hi while paused");
  assert.equal(sent.length, n);
  await setShop({ paused_by_admin: false });
  for (const b of [{ due_on: "2027-13-40" }, { plan: "platinum" }, { plan: "constructor" }, { owner_whatsapp: "123" }, { subscription_id: "plan_1" }, {}]) assert.equal((await setShop(b)).status, 400, JSON.stringify(b));
});

test("Razorpay AutoPay: signed, counted once, linked by subscription", async () => {
  const { secret, url } = (await admin.get("/admin/payments")).data.webhook;
  assert.equal(url, "https://shop.test/webhooks/billing");
  const until = addMonths(today, 1);
  const hook = (event, sub, pay, sig) => {
    const raw = JSON.stringify({ event, payload: { subscription: { entity: sub }, ...(pay ? { payment: { entity: pay } } : {}) } });
    return fetch(base + "/webhooks/billing", { method: "POST", headers: { "X-Razorpay-Signature": sig || createHmac("sha256", secret).update(raw).digest("hex") }, body: raw }).then((r) => r.status);
  };
  const end = Date.parse(until + "T06:00:00+05:30") / 1000;
  await setShop({ due_on: today, subscription_id: "sub_Kicks1" });

  assert.equal(await hook("subscription.charged", { id: "sub_Kicks1", status: "active", current_end: end }, { id: "pay_1", amount: 149900 }, "bad"), 400);
  assert.equal((await billing()).due_on, today, "a forged call changes nothing");
  assert.equal(await hook("subscription.pending", { id: "sub_Kicks1", status: "pending" }), 200);
  assert.equal((await billing()).status, "due");
  for (let i = 0; i < 2; i++) assert.equal(await hook("subscription.charged", { id: "sub_Kicks1", status: "active", current_end: end }, { id: "pay_1", amount: 149900 }), 200);
  assert.deepEqual([(await billing()).status, (await billing()).due_on], ["active", until]);
  const mine = (await admin.get("/admin/payments")).data.payments.filter((p) => p.ref === "pay_1");
  assert.deepEqual([mine.length, mine[0].amount], [1, 1499]);
  assert.equal((await admin.del(`/admin/payments/${mine[0].id}`)).status, 400, "Razorpay's own records stay");

  // A subscription nobody linked yet waits for the admin.
  await setShop({ due_on: addDays(today, -4), subscription_id: "" });
  await hook("subscription.charged", { id: "sub_New", status: "active", current_end: end }, { id: "pay_2", amount: 149900, contact: "+919876543210" });
  const loose = (await admin.get("/admin/payments")).data.payments.find((p) => p.ref === "pay_2");
  assert.equal(loose.shop_id, null);
  assert.equal((await billing()).status, "stopped");
  assert.equal((await admin.post(`/admin/payments/${loose.id}/shop`, { shop_id: shopId })).status, 200);
  assert.deepEqual([(await billing()).status, (await billing()).due_on], ["active", until]);
  assert.equal((await admin.post(`/admin/payments/${loose.id}/shop`, { shop_id: shopId })).status, 409);
  assert.equal((await repo.getShop(db, shopId)).subscription_id, "sub_New");
});

test("leads: import keeps the order, skips repeats and bad rows; notes survive a website form", async () => {
  const leads = [
    { shop_name: "First", instagram: "@first.shop", notes: "DM only" },
    { shop_name: "Second", instagram: "second_shop" },
    { shop_name: "Kovai Kicks", instagram: "kovai.kicks" },
    { shop_name: "Broken", instagram: "not a handle" },
  ];
  const r = (await admin.post("/admin/applications/import", { leads })).data;
  assert.deepEqual([r.added, r.already, r.problems.length], [2, 1, 1]);
  assert.match(r.problems[0], /^Broken:/);
  let list = (await admin.get("/admin/applications")).data.applications;
  assert.deepEqual(list.filter((a) => a.source === "list").map((a) => a.shop_name), ["First", "Second"]);

  const first = list.find((a) => a.shop_name === "First");
  assert.equal((await admin.post(`/admin/applications/${first.id}`, { next_on: "2027-01-05", notes: "Call after Pongal" })).data.application.next_on, "2027-01-05");
  assert.equal((await admin.post(`/admin/applications/${first.id}`, { next_on: "tomorrow" })).status, 400);
  assert.equal((await admin.post(`/admin/applications/${first.id}`, { instagram: "second_shop" })).status, 409);
  assert.equal((await client().post("/apply", { shop_name: "First Shop", instagram: "first.shop", whatsapp: "9876500000" })).status, 200);
  list = (await admin.get("/admin/applications")).data.applications;
  const again = list.find((a) => a.id === first.id);
  assert.deepEqual([again.source, again.notes, again.whatsapp], ["website", "Call after Pongal", "9876500000"]);
  assert.equal((await admin.del(`/admin/applications/${first.id}`)).status, 200);
  assert.equal((await admin.del(`/admin/applications/${first.id}`)).status, 404);
});

test("the panel's own address serves only the panel", () => {
  const url = parseAdminUrl("admin.shop.test");
  const at = (host, p) => adminRoute(host, p, url);
  const page = { file: "/admin/dist/index.html" };
  const asset = { file: "/admin/dist/_astro/App.D3f_x-1.js", immutable: true };
  assert.deepEqual(at("admin.shop.test", "/"), page);
  assert.deepEqual(at("admin.shop.test", "/admin/_astro/App.D3f_x-1.js"), asset);
  assert.deepEqual(at("admin.shop.test", "/admin/_astro/figtree-latin-400-normal-g7Dteg.woff2"), { file: "/admin/dist/_astro/figtree-latin-400-normal-g7Dteg.woff2", immutable: true });
  assert.deepEqual(at("admin.shop.test", "/admin/_astro/favicon.C3xYz_1-.svg"), { file: "/admin/dist/_astro/favicon.C3xYz_1-.svg", immutable: true });
  for (const p of ["/shopkeep-logo.svg", "/api/v1/me", "/api/v1/auth/login", "/api/v1/admin/shops"]) assert.deepEqual(at("ADMIN.shop.test", p), { file: p }, p);
  for (const p of ["/index.html", "/app/", "/api/v1/auth/signup", "/api/chat", "/webhooks/razorpay/x", "/server.mjs", "/admin/../server.mjs", "/admin/%2e%2e/.env", "/admin/_astro/../../server.mjs"]) assert.deepEqual(at("admin.shop.test", p), { deny: true }, p);
  assert.deepEqual(at("shop.test", "/admin/"), { redirect: "https://admin.shop.test/" });
  assert.equal(at("shop.test", "/app/"), null);
  // Without its own address it's at /admin/, and its source files aren't served.
  for (const p of ["/admin", "/admin/", "/admin/index.html"]) assert.deepEqual(adminRoute("shop.test", p, null), page, p);
  assert.deepEqual(adminRoute("shop.test", "/admin/_astro/App.D3f_x-1.js", null), asset);
  for (const p of ["/admin/package.json", "/admin/src/components/App.tsx", "/admin/stamp.mjs", "/admin/dist/index.html"]) assert.deepEqual(adminRoute("shop.test", p, null), { deny: true }, p);
  assert.equal(parseAdminUrl(""), null);
});

test("the built panel matches its source", () => {
  assert.equal(builtStamp(), sourceStamp(), "The panel's source changed. Run: npm run build:admin");
  const html = fs.readFileSync(new URL("../admin/dist/index.html", import.meta.url), "utf8");
  const files = [...html.matchAll(/\/admin\/(_astro\/[\w.-]+)/g)].map((m) => m[1]);
  assert.ok(files.length >= 2, "the page loads its script and styles");
  for (const f of files) assert.ok(fs.existsSync(new URL(`../admin/dist/${f}`, import.meta.url)), f);
});
