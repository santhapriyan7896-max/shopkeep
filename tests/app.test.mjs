// End-to-end tests for the real product: accounts, catalog, Instagram connect + webhook,
// AI replies with tools, Razorpay payment links + webhook, staff takeover.
// The AI, Instagram and Razorpay are replaced by fakes; the database is a real
// Postgres (PGlite, in memory).
//
//   npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { openDb } from "../src/db.mjs";
import { createApp } from "../src/app.mjs";
import { runAgent, paymentDiscussed, TOOLS } from "../src/agent.mjs";
import * as repo from "../src/repo.mjs";

const IG_SECRET = "ig-app-secret";
const IG_ACCOUNT = "17841400000000001";
const CUSTOMER = "998877665544";
const sigIg = (raw) => "sha256=" + crypto.createHmac("sha256", IG_SECRET).update(raw).digest("hex");

// ── fakes ─────────────────────────────────────────────────────
const outbound = []; // everything the server sent to Instagram / Razorpay
let linkSeq = 0;
async function fakeFetch(url, opts = {}) {
  const u = new URL(url);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  outbound.push({ url: u.href, method: opts.method || "GET", body: opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null });
  if (u.host === "api.instagram.com" && u.pathname === "/oauth/access_token") return json({ data: [{ access_token: "short-token", user_id: "app-scoped-1" }] });
  if (u.pathname === "/access_token") return json({ access_token: "long-token", token_type: "bearer", expires_in: 5184000 });
  if (u.pathname.endsWith("/me") && u.searchParams.get("fields")) return json({ user_id: IG_ACCOUNT, username: "testshop" });
  if (u.pathname.endsWith("/me/subscribed_apps")) return json({ success: true });
  if (u.pathname.endsWith("/me/messages")) return json({ recipient_id: CUSTOMER, message_id: "mid.out." + outbound.length });
  if (u.pathname.endsWith(`/${CUSTOMER}`)) return json({ name: "Arun K", username: "arun.k" });
  if (u.host === "api.razorpay.com" && (opts.method || "GET") === "GET")
    return Buffer.from(String(opts.headers.Authorization).split(" ")[1], "base64").toString().startsWith("rzp_test_bad:") ? json({ error: { description: "auth" } }, 401) : json({ items: [] });
  if (u.host === "api.razorpay.com") {
    linkSeq++;
    return json({ id: `plink_${linkSeq}`, short_url: `https://rzp.io/i/test${linkSeq}` });
  }
  return json({ error: { message: "unexpected " + u.href } }, 404);
}
const igSends = () => outbound.filter((o) => o.url.includes("/me/messages")).map((o) => o.body);

// A scripted "AI": reads the product id out of the real system prompt and calls the
// real tools, so prompt building and tool code both run.
const fakeAi = {
  provider: "fake",
  model: "fake-1",
  isQuotaError: () => false,
  async run({ system, messages, runTool }) {
    const last = messages[messages.length - 1].content;
    const productId = (system.match(/"id":"([0-9a-f]{8})"/) || [])[1];
    const order = (payment, phone = "98765 43210") =>
      runTool("save_order", { product_id: productId, version: "player", size: "L", quantity: 1, personalization: "", customer_name: "Arun", phone, address: "12 Gandhi Street, RS Puram, Coimbatore", pincode: "641002", payment });
    if (/bad phone/.test(last)) {
      const out = await order("UPI", "12345");
      return { texts: [out.error ? "Can you check the phone number? It needs 10 digits." : "booked?"] };
    }
    if (/book upi/.test(last)) {
      if (/Orders already booked in this chat/.test(system) && !/TEST-\d+: .*cancelled/.test(system) && /ok book upi/.test(last)) {
        // the real tool must refuse a duplicate even if the model tries
        const again = await order("UPI");
        return { texts: [again.already_booked ? `Already booked ${again.order_number}` : `Booked again ${again.order_number}`] };
      }
      const out = await order("UPI");
      return { texts: [`Booked ✅ Order ${out.order_number}, total ₹${out.total}.`] };
    }
    if (/book cod/.test(last)) {
      const out = await order("COD");
      return { texts: [`Order ${out.order_number} placed, the team will confirm it soon.`] };
    }
    if (/where is my order/.test(last)) {
      const out = await runTool("find_orders", {});
      return { texts: [`Your order ${out.orders[0].number} is ${out.orders[0].status}.`] };
    }
    if (/refund/.test(last)) {
      await runTool("handoff_to_human", { priority: "urgent", summary: "Wants a refund" });
      return { texts: ["Sorry about that. The team will reply during team hours."] };
    }
    if (/show me/.test(last)) {
      const withPhotos = [...system.matchAll(/"id":"([0-9a-f]{8})"[^{}]*(?:\{[^{}]*\}[^{}]*)*?"hasPhotos":true/g)].map((x) => x[1]);
      const out = await runTool("send_photos", { product_id: withPhotos[0] || productId });
      return { texts: [out.error ? "No photo yet" : /Photos already sent in this chat/.test(system) ? "Here it is again" : "Here it is"] };
    }
    if (/refuse/.test(last)) return { texts: [], refused: true };
    return { texts: [`Hi! We have ${productId ? "jerseys" : "nothing yet"}.\n\nWhich size do you need?`] };
  },
};

// ── server ────────────────────────────────────────────────────
let server, base, db, app;
before(async () => {
  db = await openDb();
  app = createApp({
    db,
    ai: fakeAi,
    fetchImpl: fakeFetch,
    debounceOverrideMs: 0,
    log: { error() {}, warn() {}, log() {} },
    config: { appSecret: "s".repeat(40), publicUrl: "https://shop.test", igMode: "instagram", igAppId: "123", igAppSecret: IG_SECRET, igVerifyToken: "verify-me", jobs: false },
  });
  server = http.createServer(async (req, res) => {
    if (!(await app.handle(req, res, new URL(req.url, "http://x")))) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  app.close();
  server.close();
  await db.close();
});

function client() {
  let cookie = "";
  async function call(method, path, body) {
    const r = await fetch(base + path, {
      method,
      redirect: "manual",
      headers: { Cookie: cookie, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await r.text();
    let data = text;
    try {
      data = JSON.parse(text);
    } catch {}
    return { status: r.status, data, headers: r.headers };
  }
  return { call, get: (p) => call("GET", p), post: (p, b = {}) => call("POST", p, b), put: (p, b) => call("PUT", p, b), del: (p) => call("DELETE", p, {}) };
}

async function until(fn, ms = 3000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 20));
  }
}

async function postWebhook(body) {
  const raw = JSON.stringify(body);
  return fetch(base + "/webhooks/instagram", { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sigIg(raw) }, body: raw });
}
const dm = (text, mid, extra = {}) => ({
  object: "instagram",
  entry: [{ id: IG_ACCOUNT, time: Date.now(), messaging: [{ sender: { id: CUSTOMER }, recipient: { id: IG_ACCOUNT }, timestamp: Date.now(), message: { mid, text, ...extra } }] }],
});
const echo = (text, mid) => ({
  object: "instagram",
  entry: [{ id: IG_ACCOUNT, time: Date.now(), messaging: [{ sender: { id: IG_ACCOUNT }, recipient: { id: CUSTOMER }, timestamp: Date.now(), message: { mid, text, is_echo: true } }] }],
});

// ── tests ─────────────────────────────────────────────────────
const owner = client();
let productId;

test("sign up, sign in, wrong password, signed-out access", async () => {
  assert.equal((await owner.get("/api/v1/me")).status, 401);
  const bad = await owner.post("/api/v1/auth/signup", { email: "owner@shop.test", password: "short", shop_name: "Test Shop" });
  assert.equal(bad.status, 400);
  const ok = await owner.post("/api/v1/auth/signup", { email: "Owner@Shop.test", password: "correct horse", name: "Priya", shop_name: "Test Shop" });
  assert.equal(ok.status, 200);
  const me = await owner.get("/api/v1/me");
  assert.equal(me.data.shop.name, "Test Shop");
  assert.equal(me.data.shop.order_prefix, "TEST");
  assert.equal(me.data.shop.instagram.connected, false);
  const dup = await client().post("/api/v1/auth/signup", { email: "owner@shop.test", password: "correct horse", shop_name: "X" });
  assert.equal(dup.status, 409);
  const wrong = await client().post("/api/v1/auth/login", { email: "owner@shop.test", password: "nope nope" });
  assert.equal(wrong.status, 401);
  const c = client();
  assert.equal((await c.post("/api/v1/auth/login", { email: "OWNER@shop.test", password: "correct horse" })).status, 200);
  assert.equal((await c.get("/api/v1/me")).status, 200);
});

test("JSON is required for changes (blocks cross-site form posts)", async () => {
  const r = await fetch(base + "/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "email=a&password=b" });
  assert.equal(r.status, 415);
});

test("shop settings and products", async () => {
  const s = await owner.put("/api/v1/shop", { settings: { handle: "@testshop", delivery_fee: 70, free_delivery_above: 999, cod_fee: 50, payments: { upi: true, cod: true }, staff_hours: "10 AM – 8 PM", nonsense: "dropped" } });
  assert.equal(s.status, 200);
  assert.equal(s.data.shop.settings.handle, "testshop");
  assert.equal(s.data.shop.settings.nonsense, undefined);
  const p = await owner.post("/api/v1/products", { name: "Ferrari F1 Jersey", category: "F1", prices: { fan: 599, player: 899 }, sizes: { M: 3, L: 10, XL: 0 }, keywords: "ferrari, f1", post_urls: ["https://www.instagram.com/p/ABC123/"] });
  assert.equal(p.status, 200);
  productId = p.data.product.id;
  assert.deepEqual(p.data.product.keywords, ["ferrari", "f1"]);
  assert.equal((await owner.post("/api/v1/products", { name: "" })).status, 400);
  const list = await owner.get("/api/v1/products");
  assert.equal(list.data.products.length, 1);
});

test("another shop can't see or change this shop's data", async () => {
  const other = client();
  await other.post("/api/v1/auth/signup", { email: "rival@shop.test", password: "another pass", shop_name: "Rival" });
  assert.equal((await other.get("/api/v1/products")).data.products.length, 0);
  assert.equal((await other.put(`/api/v1/products/${productId}`, { name: "Hacked" })).status, 404);
  await other.del(`/api/v1/products/${productId}`);
  assert.equal((await owner.get("/api/v1/products")).data.products[0].name, "Ferrari F1 Jersey");
});

test("test chat talks to the assistant and books a UPI order (manual UPI ID)", async () => {
  await owner.put("/api/v1/shop", { settings: { upi_id: "testshop@okaxis" } });
  const hi = await owner.post("/api/v1/test-chat", { text: "hi price?" });
  assert.equal(hi.status, 200);
  const texts = hi.data.messages.map((m) => m.text);
  assert.ok(texts.includes("Hi! We have jerseys."), texts.join(" | "));
  assert.ok(texts.includes("Which size do you need?"));
  const book = await owner.post("/api/v1/test-chat", { text: "book upi" });
  const last = book.data.messages.slice(-2).map((m) => m.text);
  assert.match(last[0], /Order TEST-1001, total ₹969/); // 899 + 70 delivery
  assert.match(last[1], /testshop@okaxis/);
  const orders = (await owner.get("/api/v1/orders")).data.orders;
  assert.equal(orders[0].status, "awaiting_payment");
  const product = (await owner.get("/api/v1/products")).data.products[0];
  assert.equal(product.sizes.L, 9, "stock goes down");
  await owner.post("/api/v1/test-chat/reset");
  assert.equal((await owner.get("/api/v1/test-chat")).data.messages.length, 0);
});

test("asking to book the same thing again doesn't create a second order", async () => {
  await owner.post("/api/v1/test-chat/reset");
  const before = (await owner.get("/api/v1/orders")).data.orders.length;
  const first = await owner.post("/api/v1/test-chat", { text: "book upi" });
  const n1 = first.data.messages.map((m) => m.text).join(" ").match(/TEST-\d+/)[0];
  const again = await owner.post("/api/v1/test-chat", { text: "ok book upi" });
  assert.equal((await owner.get("/api/v1/orders")).data.orders.length, before + 1, "still one new order");
  assert.ok(again.data.messages.some((m) => m.text.includes(`Already booked ${n1}`)), again.data.messages.map((m) => m.text).join(" | "));
  const o = (await owner.get("/api/v1/orders")).data.orders.find((x) => x.number === n1);
  await owner.post(`/api/v1/orders/${o.id}/status`, { status: "cancelled", notify: false });
  await owner.post("/api/v1/test-chat/reset");
});

test("bad phone number is sent back to the assistant, no order saved", async () => {
  const before = (await owner.get("/api/v1/orders")).data.orders.length;
  const r = await owner.post("/api/v1/test-chat", { text: "bad phone" });
  assert.match(r.data.messages.at(-1).text, /10 digits/);
  assert.equal((await owner.get("/api/v1/orders")).data.orders.length, before);
});

test("connect Instagram (OAuth) and receive the webhook verification", async () => {
  const c = await owner.post("/api/v1/instagram/connect");
  const authUrl = new URL(c.data.url);
  assert.equal(authUrl.host, "www.instagram.com");
  assert.match(authUrl.searchParams.get("scope"), /instagram_business_manage_messages/);
  const state = authUrl.searchParams.get("state");
  const cb = await owner.get(`/auth/instagram/callback?code=abc123%23_&state=${encodeURIComponent(state)}`);
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get("location"), "/app/#settings?ig=connected");
  const me = await owner.get("/api/v1/me");
  assert.equal(me.data.shop.instagram.username, "testshop");
  assert.ok(outbound.some((o) => o.url.includes("subscribed_apps")));
  // A forged state is refused.
  const forged = await owner.get(`/auth/instagram/callback?code=x&state=forged.value`);
  assert.match(forged.headers.get("location"), /ig=error/);

  const v = await fetch(base + "/webhooks/instagram?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42");
  assert.equal(await v.text(), "42");
  const nv = await fetch(base + "/webhooks/instagram?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=42");
  assert.equal(nv.status, 403);
});

test("Instagram DM: bot off → no reply; bot on → reply sent; duplicates ignored", async () => {
  const bad = await fetch(base + "/webhooks/instagram", { method: "POST", headers: { "X-Hub-Signature-256": "sha256=00" }, body: JSON.stringify(dm("hi", "m1")) });
  assert.equal(bad.status, 401);

  assert.equal((await postWebhook(dm("hello", "mid.1"))).status, 200);
  const convs = await until(async () => (await owner.get("/api/v1/conversations")).data.conversations.find((c) => c.channel === "instagram"));
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(igSends().length, 0, "assistant is off until the owner turns it on");
  assert.equal((await until(async () => (await owner.get(`/api/v1/conversations/${convs.id}`)).data.conversation.customer_name)), "Arun K");

  await owner.put("/api/v1/shop", { bot_enabled: true });
  await postWebhook(dm("hi there", "mid.2"));
  await until(() => igSends().length >= 2);
  assert.deepEqual(igSends().map((b) => b.message.text), ["Hi! We have jerseys.", "Which size do you need?"]);
  assert.equal(igSends()[0].recipient.id, CUSTOMER);

  await postWebhook(dm("hi there", "mid.2")); // Meta retry
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(igSends().length, 2);
});

test("our own echoes are ignored; a staff reply from the Instagram app pauses the bot", async () => {
  const sentText = igSends()[0].message.text;
  await postWebhook(echo(sentText, "mid.echo.ours"));
  await new Promise((r) => setTimeout(r, 100));
  let conv = (await owner.get("/api/v1/conversations")).data.conversations.find((c) => c.channel === "instagram");
  assert.equal(conv.bot_paused_until, null);

  await postWebhook(echo("Hi Arun, this is Priya from the shop", "mid.staff.1"));
  conv = await until(async () => (await owner.get("/api/v1/conversations")).data.conversations.find((c) => c.channel === "instagram" && c.bot_paused_until));
  const before = igSends().length;
  await postWebhook(dm("ok thanks", "mid.3"));
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(igSends().length, before, "bot stays quiet while staff handle the chat");

  await owner.post(`/api/v1/conversations/${conv.id}/bot`, { paused: false });
  const detail = await owner.get(`/api/v1/conversations/${conv.id}`);
  assert.ok(detail.data.messages.some((m) => m.sender === "staff" && m.text.includes("Priya")));
});

test("UPI order with Razorpay: pay link button, signed webhook confirms, customer told", async () => {
  const wrong = await owner.put("/api/v1/payments/razorpay", { key_id: "rzp_test_bad", key_secret: "nope" });
  assert.equal(wrong.status, 400);
  assert.match(wrong.data.error, /didn't accept/);
  assert.equal((await owner.get("/api/v1/me")).data.shop.payments, null, "wrong keys aren't saved");
  const keys = await owner.put("/api/v1/payments/razorpay", { key_id: "rzp_test_abc123", key_secret: "sec", webhook_secret: "hook-secret" });
  assert.equal(keys.status, 200);
  assert.equal(keys.data.shop.payments.test_mode, true);
  assert.equal((await owner.put("/api/v1/payments/razorpay", { key_id: "nope", key_secret: "a", webhook_secret: "b" })).status, 400);

  const before = igSends().length;
  await postWebhook(dm("book upi", "mid.4"));
  await until(() => igSends().length >= before + 2);
  const [confirm, pay] = igSends().slice(before);
  const num = confirm.message.text.match(/TEST-\d+/)[0];
  assert.equal(pay.message.attachment.payload.buttons[0].url, "https://rzp.io/i/test1");
  assert.equal(pay.message.attachment.payload.buttons[0].title, "Pay ₹969");
  const rzpCall = outbound.find((o) => o.url.includes("razorpay") && o.method === "POST");
  assert.equal(rzpCall.body.amount, 96900);
  assert.equal(rzpCall.body.reference_id, num);

  const me = (await owner.get("/api/v1/me")).data.shop;
  const hook = new URL(me.urls.razorpay_webhook).pathname;
  const event = { event: "payment_link.paid", payload: { payment_link: { entity: { id: "plink_1", reference_id: num, amount: 96900, amount_paid: 96900, status: "paid" } }, payment: { entity: { id: "pay_XYZ", amount: 96900 } } } };
  const raw = JSON.stringify(event);
  const forged = await fetch(base + hook, { method: "POST", headers: { "X-Razorpay-Signature": "bad" }, body: raw });
  assert.equal(forged.status, 400);
  const sig = crypto.createHmac("sha256", "hook-secret").update(raw).digest("hex");
  const ok = await fetch(base + hook, { method: "POST", headers: { "X-Razorpay-Signature": sig }, body: raw });
  assert.equal(ok.status, 200);
  const order = (await owner.get("/api/v1/orders")).data.orders.find((o) => o.number === num);
  assert.equal(order.status, "paid");
  assert.equal(order.payment_id, "pay_XYZ");
  const paidText = igSends().at(-1).message.text;
  assert.ok(paidText.startsWith("Payment received ✅") && paidText.includes(num), paidText);

  // Razorpay retries the same webhook: nothing happens twice.
  const n = igSends().length;
  await fetch(base + hook, { method: "POST", headers: { "X-Razorpay-Signature": sig }, body: raw });
  assert.equal(igSends().length, n);
});

test("payment method: never guessed; asked for unless the shop has only one", async () => {
  const shop = await db.one("select * from shops order by created_at limit 1");
  const products = (await db.query("select * from products where shop_id = $1", [shop.id])).filter((p) => p.sizes && p.sizes.L > 1).slice(0, 1);
  const p = products[0];
  const count = async () => Number((await db.one("select count(*) as n from orders where shop_id = $1", [shop.id])).n);
  // One save_order call by the model, in a fresh chat.
  const book = async ({ payment, said, payments = { upi: true, cod: true } }) => {
    const conversation = await db.one("insert into conversations (shop_id, channel, external_id) values ($1, 'test', $2) returning *", [shop.id, "pay-" + crypto.randomUUID()]);
    let out;
    const ai = {
      async run({ runTool }) {
        out = await runTool("save_order", { product_id: p.id.slice(0, 8), version: Object.keys(p.prices)[0], size: "L", quantity: 1, personalization: "", customer_name: "Arun", phone: "9876543210", address: "12 Gandhi Street, RS Puram, Coimbatore", pincode: "641002", payment });
        return { texts: [] };
      },
    };
    await runAgent({ ai, db, shop: { ...shop, settings: { ...shop.settings, payments } }, products, conversation, messages: [{ role: "user", content: said }] });
    return out;
  };
  const details = "Arun, 9876543210, 12 Gandhi Street, RS Puram, Coimbatore 641002";
  const n = await count();
  for (const payment of ["NOT_CHOSEN", undefined, "UPI", "COD"]) assert.match((await book({ payment, said: details })).error, /UPI or COD\?/, `${payment} without the customer saying so`);
  assert.equal(await count(), n, "nothing booked");
  assert.match((await book({ payment: "COD", said: details + " cod", payments: { upi: true, cod: false } })).error, /COD is not offered/);
  assert.ok((await book({ payment: "COD", said: details + ", cash on delivery" })).order_number);
  assert.ok((await book({ payment: "UPI", said: details + ", gpay" })).order_number);
  assert.ok((await book({ payment: "NOT_CHOSEN", said: details, payments: { upi: true, cod: false } })).order_number, "only UPI offered: no need to ask");
  const codOnly = await book({ payment: "NOT_CHOSEN", said: details, payments: { upi: false, cod: true } });
  assert.ok(codOnly.order_number, "only COD offered: no need to ask");
  // By number, not "the newest": orders saved in the same millisecond have no newest.
  assert.equal((await db.one("select payment from orders where shop_id = $1 and number = $2", [shop.id, codOnly.order_number])).payment, "COD");
  // Later tests take "the order waiting for review", so leave none behind.
  await db.query("delete from orders where conversation_id in (select id from conversations where shop_id = $1 and external_id like 'pay-%')", [shop.id]);
  // Answering "the first one" is fine once the assistant has asked.
  assert.ok(paymentDiscussed([{ role: "assistant", content: "UPI or COD?" }, { role: "user", content: "first one" }]));
  assert.ok(!paymentDiscussed([{ role: "user", content: "L size venum, code iruka?" }]));
  assert.ok(TOOLS.find((t) => t.name === "save_order").input_schema.properties.payment.enum.includes("NOT_CHOSEN"));
});

test("COD order goes to review; owner confirms, ships with tracking, customer is told", async () => {
  await postWebhook(dm("book cod", "mid.5"));
  const order = await until(async () => (await owner.get("/api/v1/orders?status=review")).data.orders[0]);
  assert.equal(order.total, 899 + 70 + 50);
  const alerts = (await owner.get("/api/v1/alerts")).data.alerts;
  assert.ok(alerts.some((a) => a.kind === "cod_review" && a.title.includes(order.number)));

  const wrong = await owner.post(`/api/v1/orders/${order.id}/status`, { status: "delivered" });
  assert.equal(wrong.status, 409);
  const c = await owner.post(`/api/v1/orders/${order.id}/status`, { status: "confirmed" });
  assert.equal(c.data.told, true);
  assert.match(igSends().at(-1).message.text, new RegExp(`${order.number} is confirmed`));
  await owner.post(`/api/v1/orders/${order.id}/status`, { status: "shipped", tracking: "DTDC D123" });
  assert.match(igSends().at(-1).message.text, /on the way[\s\S]*DTDC D123/);

  await postWebhook(dm("where is my order", "mid.6"));
  await until(() => /is shipped/.test(igSends().at(-1).message.text || ""));
});

test("cancelling restores stock", async () => {
  const p0 = (await owner.get("/api/v1/products")).data.products[0];
  await owner.post("/api/v1/test-chat", { text: "book cod" });
  const p1 = (await owner.get("/api/v1/products")).data.products[0];
  assert.equal(p1.sizes.L, p0.sizes.L - 1);
  const order = (await owner.get("/api/v1/orders?status=review")).data.orders[0];
  await owner.post(`/api/v1/orders/${order.id}/status`, { status: "cancelled" });
  const p2 = (await owner.get("/api/v1/products")).data.products[0];
  assert.equal(p2.sizes.L, p0.sizes.L);
});

test("a product without sizes has its own stock, which orders use up and can't oversell", async () => {
  const sid = (await db.one("select shop_id from products where id = $1", [productId])).shop_id;
  const mug = (await owner.post("/api/v1/products", { name: "Mug", prices: { standard: 250 }, stock: "2" })).data.product;
  assert.equal(mug.stock, 2);
  const buy = () => repo.createOrder(db, sid, { conversationId: null, productId: mug.id, productName: "Mug", version: null, size: null, quantity: 1, personalization: null, itemTotal: 250, deliveryFee: 0, codFee: 0, total: 250, payment: "COD", status: "review", customerName: "A", phone: "9876543210", address: "1 St", pincode: "641001" });
  const stock = async () => (await repo.getProduct(db, sid, mug.id)).stock;
  const order = await buy();
  assert.equal(await stock(), 1);

  // The owner's screen still says 2: hiding keeps the sale, and 2 → 12 means ten more.
  const seen = { sizes: {}, stock: 2 };
  assert.equal((await owner.put(`/api/v1/products/${mug.id}`, { ...mug, active: false, seen })).data.product.stock, 1);
  assert.equal((await owner.put(`/api/v1/products/${mug.id}`, { ...mug, stock: 12, seen })).data.product.stock, 11);
  // A page that doesn't know about stock leaves it alone.
  assert.equal((await owner.put(`/api/v1/products/${mug.id}`, { name: "Mug", prices: { standard: 250 } })).data.product.stock, 11);

  await owner.put(`/api/v1/products/${mug.id}`, { ...mug, stock: 1 });
  const both = await Promise.allSettled([buy(), buy()]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"], "only one customer gets the last one");
  assert.ok(both.find((r) => r.status === "rejected").reason.outOfStock);
  assert.equal(await stock(), 0);
  await owner.post(`/api/v1/orders/${order.id}/status`, { status: "cancelled", notify: false });
  assert.equal(await stock(), 1);

  assert.equal((await owner.put(`/api/v1/products/${mug.id}`, { ...mug, stock: "" })).data.product.stock, null);
  await buy(); // not counted, so never sold out
  assert.equal(await stock(), null);
  await owner.del(`/api/v1/products/${mug.id}`);
});

test("changing sizes keeps what sold meanwhile", async () => {
  const p = (await owner.post("/api/v1/products", { name: "Tee", prices: { standard: 300 }, sizes: { M: 5, L: 1 } })).data.product;
  await db.query("update products set sizes = '{\"M\": 4, \"L\": 1}' where id = $1", [p.id]);
  const r = await owner.put(`/api/v1/products/${p.id}`, { ...p, sizes: { M: 15, XL: 3 }, seen: { sizes: p.sizes, stock: null } });
  assert.deepEqual(r.data.product.sizes, { M: 14, XL: 3 });
  await owner.del(`/api/v1/products/${p.id}`);
});

test("hand-off and refusals flag the chat for a person", async () => {
  await postWebhook(dm("I want a refund", "mid.7"));
  const conv = await until(async () => (await owner.get("/api/v1/conversations?filter=needs_human")).data.conversations[0]);
  assert.equal(conv.needs_human, true);
  await owner.post(`/api/v1/conversations/${conv.id}/resolve`);
  await postWebhook(dm("please refuse this", "mid.8"));
  await until(async () => (await owner.get("/api/v1/conversations?filter=needs_human")).data.conversations.length === 1);
  assert.match(igSends().at(-1).message.text, /team will get back to you soon/);
});

test("staff reply from the dashboard goes to Instagram and pauses the bot", async () => {
  const conv = (await owner.get("/api/v1/conversations")).data.conversations.find((c) => c.channel === "instagram");
  const r = await owner.post(`/api/v1/conversations/${conv.id}/reply`, { text: "Refund done, sorry!" });
  assert.equal(r.status, 200);
  assert.equal(igSends().at(-1).message.text, "Refund done, sorry!");
  const after = (await owner.get(`/api/v1/conversations/${conv.id}`)).data.conversation;
  assert.ok(new Date(after.bot_paused_until) > new Date());
});

test("stats", async () => {
  const s = (await owner.get("/api/v1/stats")).data;
  assert.ok(s.orders_24h >= 4);
  assert.ok(s.revenue_24h >= 969);
  assert.equal(s.products, (await owner.get("/api/v1/products")).data.products.length);
});

test("analytics: sales by day, compared with the days before, without test-chat or unpaid orders", async () => {
  const shop = await db.one("insert into shops (name) values ('Analytics shop') returning id");
  const other = await db.one("insert into shops (name) values ('Another shop') returning id");
  const add = (shopId, name, total, daysAgo, { status = "paid", from = "Placed on Instagram" } = {}) =>
    db.query(
      `insert into orders (shop_id, number, product_name, quantity, item_total, total, payment, status, customer_name, phone, address, pincode, history, created_at)
       values ($1, gen_random_uuid()::text, $2, 2, $3::int - 50, $3::int, 'UPI', $4, 'A', '9', 'x', '641002', jsonb_build_array(jsonb_build_object('text', $5::text)), now() - $6::int * interval '1 day')`,
      [shopId, name, total, status, from, daysAgo],
    );
  await add(shop.id, "Red shirt", 500, 0);
  await add(shop.id, "Blue shirt", 900, 6, { status: "delivered" });
  await add(shop.id, "Red shirt", 300, 7);
  await add(shop.id, "Red shirt", 5000, 0, { status: "awaiting_payment" });
  await add(shop.id, "Red shirt", 5000, 0, { status: "cancelled" });
  await add(shop.id, "Red shirt", 5000, 0, { from: "Placed in the test chat" });
  await add(other.id, "Red shirt", 5000, 0);

  const week = await repo.analytics(db, shop.id, 7);
  assert.deepEqual([week.sales, week.orders, week.customers], [1400, 2, 0]);
  assert.deepEqual(week.before, { sales: 300, orders: 1 });
  assert.deepEqual(week.daily.map((d) => d.sales), [900, 0, 0, 0, 0, 0, 500]);
  assert.deepEqual(week.products, [{ name: "Blue shirt", sold: 2, sales: 850 }, { name: "Red shirt", sold: 2, sales: 450 }]);
  const month = await repo.analytics(db, shop.id, 30);
  assert.deepEqual([month.daily.length, month.sales, month.orders], [30, 1700, 3]);

  assert.equal((await owner.get("/api/v1/analytics?days=30")).data.daily.length, 30);
  assert.equal((await owner.get("/api/v1/analytics?days=9999")).data.days, 7);
  assert.equal((await client().get("/api/v1/analytics")).status, 401);
});

test("Razorpay without a webhook secret uses the one Shopkeep made for the shop", async () => {
  const me = (await owner.get("/api/v1/me")).data.shop;
  assert.match(me.urls.razorpay_webhook_secret, /^sk_[\w-]{24}$/);
  assert.equal((await owner.put("/api/v1/payments/razorpay", { key_id: "rzp_test_abc123", key_secret: "sec" })).status, 200);
  const hook = new URL(me.urls.razorpay_webhook).pathname;
  const raw = JSON.stringify({ event: "payment_link.created", payload: {} });
  const sign = (secret) => crypto.createHmac("sha256", secret).update(raw).digest("hex");
  assert.equal((await fetch(base + hook, { method: "POST", headers: { "X-Razorpay-Signature": sign("hook-secret") }, body: raw })).status, 400, "the old secret no longer works");
  assert.equal((await fetch(base + hook, { method: "POST", headers: { "X-Razorpay-Signature": sign(me.urls.razorpay_webhook_secret) }, body: raw })).status, 200);
});

test("shop logo: upload, show, replace, remove, and only for the shop's own people", async () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("pixels")]);
  assert.equal((await owner.get("/api/v1/me")).data.shop.logo_url, null);
  assert.equal((await owner.get("/api/v1/shop/logo")).status, 404);
  assert.equal((await owner.put("/api/v1/shop/logo", { data: Buffer.from("<svg onload=alert(1)>").toString("base64") })).status, 400);
  assert.equal((await owner.put("/api/v1/shop/logo", {})).status, 400);

  const first = (await owner.put("/api/v1/shop/logo", { data: png.toString("base64") })).data.shop.logo_url;
  const shown = await owner.get(first);
  assert.equal(shown.status, 200);
  assert.equal(shown.headers.get("content-type"), "image/png");
  assert.equal((await owner.get("/api/v1/me")).data.shop.logo_url, first);

  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("pixels")]);
  const second = (await owner.put("/api/v1/shop/logo", { data: jpg.toString("base64") })).data.shop.logo_url;
  assert.notEqual(second, first);
  assert.equal((await owner.get(second)).headers.get("content-type"), "image/jpeg");

  assert.equal((await client().get(second)).status, 401);
  const other = client();
  await other.post("/api/v1/auth/signup", { email: "logo-other@x.test", password: "password1", name: "O", shop_name: "Other" });
  assert.equal((await other.get(second)).status, 404);

  assert.equal((await owner.del("/api/v1/shop/logo")).data.shop.logo_url, null);
  assert.equal((await owner.get("/api/v1/shop/logo")).status, 404);
});

test("product photos: upload, limits, public address, and the assistant sends them", async () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("pixels")]).toString("base64");
  const shop = client();
  await shop.post("/api/v1/auth/signup", { email: "photos@x.test", password: "password1", name: "P", shop_name: "Photo Shop" });
  const id = (await shop.post("/api/v1/products", { name: "Red Jersey", prices: { standard: 500 } })).data.product.id;
  const photosOf = async () => (await shop.get("/api/v1/products")).data.products.find((p) => p.id === id).photos;
  assert.deepEqual(await photosOf(), []);
  const ask = async (text) => (await shop.post("/api/v1/test-chat", { text })).data.messages.filter((m) => m.sender === "bot");
  assert.deepEqual((await ask("show me the red one")).map((m) => m.text), ["No photo yet"]);
  await shop.post("/api/v1/test-chat/reset");

  const url = `/api/v1/products/${id}/photos`;
  const webp = Buffer.from("RIFF0000WEBPpixels").toString("base64");
  for (const data of [webp, Buffer.from("<svg>").toString("base64"), ""]) assert.equal((await shop.post(url, { data })).status, 400);
  assert.equal((await owner.post(url, { data: png })).status, 404, "another shop can't add photos");
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push((await shop.post(url, { data: png })).data.photo);
  assert.equal((await shop.post(url, { data: png })).status, 400, "five at most");
  assert.deepEqual(await photosOf(), ids, "in the order they were added");

  const open = await client().get(`/api/v1/photos/${ids[0]}`);
  assert.equal(open.status, 200, "Instagram can fetch it without a login");
  assert.equal(open.headers.get("content-type"), "image/png");

  await owner.del(`${url}/${ids[4]}`);
  assert.equal((await photosOf()).length, 5, "another shop can't delete them");
  await shop.del(`${url}/${ids[4]}`);
  assert.deepEqual(await photosOf(), ids.slice(0, 4));
  assert.equal((await client().get(`/api/v1/photos/${ids[4]}`)).status, 404);
  await shop.put(`/api/v1/products/${id}`, { name: "Red Jersey", prices: { standard: 550 } });
  assert.equal((await photosOf()).length, 4, "editing the product keeps its photos");

  const first = await ask("show me the red one");
  assert.deepEqual(first.map((m) => m.attachments[0]?.url ?? m.text), [...ids.slice(0, 3).map((x) => `/api/v1/photos/${x}`), "Here it is"], "photos, then the text");
  assert.equal((await ask("show me again")).at(-1).text, "Here it is again", "the assistant knows they were sent");

  await shop.del(`/api/v1/products/${id}`);
  assert.equal((await client().get(`/api/v1/photos/${ids[0]}`)).status, 404);
});

test("a DM asking about a product gets its photo on Instagram", async () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("pixels")]).toString("base64");
  const product = (await owner.get("/api/v1/products")).data.products.find((p) => p.active);
  const { photo } = (await owner.post(`/api/v1/products/${product.id}/photos`, { data: jpg })).data;
  const conv = (await owner.get("/api/v1/conversations")).data.conversations.find((c) => c.channel === "instagram");
  await owner.post(`/api/v1/conversations/${conv.id}/bot`, { paused: false });
  const before = igSends().length;
  await postWebhook(dm("show me the jersey", "mid.photo.1"));
  await until(() => igSends().length >= before + 2);
  const [image, text] = igSends().slice(before);
  assert.deepEqual(image.message, { attachment: { type: "image", payload: { url: `https://shop.test/api/v1/photos/${photo}` } } });
  assert.equal(text.message.text, "Here it is");
});
