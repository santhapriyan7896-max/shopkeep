// Password change and admin reset links.
//
//   npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb } from "../src/db.mjs";
import { createApp } from "../src/app.mjs";
import { aiMeter, meterGemini } from "../src/ai-meter.mjs";

let server, base, db, app, config;
before(async () => {
  db = await openDb();
  app = createApp({
    db,
    ai: null,
    log: { error() {}, warn() {}, log() {} },
    config: (config = { appSecret: "a".repeat(40), publicUrl: "https://shop.test", adminEmails: "Admin@coge.test", jobs: false }),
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

let ipSeq = 0;
function client() {
  let cookie = "";
  const ip = `10.0.0.${++ipSeq}`; // each "device" has its own sign-in rate limit
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { Cookie: cookie, "X-Forwarded-For": ip, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  return { get: (p) => call("GET", p), post: (p, b = {}) => call("POST", p, b), del: (p) => call("DELETE", p, {}) };
}

test("change password: needs the current one, signs out other devices", async () => {
  const phone = client();
  const laptop = client();
  assert.equal((await phone.post("/api/v1/auth/signup", { email: "owner@shop.test", password: "first password", shop_name: "Shop A" })).status, 200);
  assert.equal((await laptop.post("/api/v1/auth/login", { email: "owner@shop.test", password: "first password" })).status, 200);

  assert.equal((await phone.post("/api/v1/auth/password", { current_password: "wrong one!", new_password: "second password" })).status, 400);
  assert.equal((await phone.post("/api/v1/auth/password", { current_password: "first password", new_password: "short" })).status, 400);
  assert.equal((await phone.post("/api/v1/auth/password", { current_password: "first password", new_password: "second password" })).status, 200);

  assert.equal((await phone.get("/api/v1/me")).status, 200, "the device that changed it stays signed in");
  assert.equal((await laptop.get("/api/v1/me")).status, 401, "other devices are signed out");
  assert.equal((await client().post("/api/v1/auth/login", { email: "owner@shop.test", password: "first password" })).status, 401);
  assert.equal((await client().post("/api/v1/auth/login", { email: "owner@shop.test", password: "second password" })).status, 200);
});

test("only admins can make reset links; a link works once", async () => {
  const admin = client();
  assert.equal((await admin.post("/api/v1/auth/signup", { email: "admin@coge.test", password: "admin password", shop_name: "CoGe" })).status, 200);
  assert.equal((await admin.get("/api/v1/me")).data.user.is_admin, true);

  const owner = client();
  assert.equal((await owner.post("/api/v1/auth/signup", { email: "forgetful@shop.test", password: "old password", shop_name: "Shop B" })).status, 200);
  assert.equal((await owner.get("/api/v1/me")).data.user.is_admin, false);
  assert.equal((await owner.post("/api/v1/admin/reset-link", { email: "admin@coge.test" })).status, 403);
  assert.equal((await admin.post("/api/v1/admin/reset-link", { email: "nobody@shop.test" })).status, 404);

  const made = await admin.post("/api/v1/admin/reset-link", { email: "Forgetful@shop.test" });
  assert.equal(made.status, 200);
  assert.match(made.data.url, /^https:\/\/shop\.test\/app\/#reset=/);
  const token = made.data.url.split("#reset=")[1];

  const anon = client();
  assert.equal((await anon.post("/api/v1/auth/reset", { token: token + "x", password: "brand new pass" })).status, 400);
  assert.equal((await anon.post("/api/v1/auth/reset", { token, password: "short" })).status, 400);
  assert.equal((await anon.post("/api/v1/auth/reset", { token, password: "brand new pass" })).status, 200);
  assert.equal((await anon.get("/api/v1/me")).data.shop.name, "Shop B", "reset signs the owner in");
  assert.equal((await owner.get("/api/v1/me")).status, 401, "old sessions are signed out");
  assert.equal((await client().post("/api/v1/auth/reset", { token, password: "another new one" })).status, 400, "the link only works once");
});

test("founding-spot form: validates, cleans up, updates repeats; only admins see it", async () => {
  const visitor = client();
  assert.equal((await visitor.post("/api/v1/apply", { shop_name: "", instagram: "x", whatsapp: "9876543210" })).status, 400);
  assert.equal((await visitor.post("/api/v1/apply", { shop_name: "Kits", instagram: "bad handle!", whatsapp: "9876543210" })).status, 400);
  assert.equal((await visitor.post("/api/v1/apply", { shop_name: "Kits", instagram: "@kits", whatsapp: "12345" })).status, 400);

  const first = await visitor.post("/api/v1/apply", { shop_name: "Kits Corner", instagram: "https://www.instagram.com/Kits.Corner/?hl=en", whatsapp: "+91 98765-43210", sells: "Jerseys", dms_per_day: "10–50", city: "Coimbatore" });
  assert.equal(first.status, 200);
  assert.equal((await client().post("/api/v1/apply", { shop_name: "Kits Corner", instagram: "@kits.corner", whatsapp: "09876500000", dms_per_day: "lots" })).status, 200, "same shop again updates it");
  assert.equal((await client().post("/api/v1/apply", { shop_name: "Bot", instagram: "bot", whatsapp: "9876543210", website: "http://spam" })).status, 200, "bots get a quiet ok");

  const owner = client();
  await owner.post("/api/v1/auth/signup", { email: "plain@shop.test", password: "plain password", shop_name: "Shop C" });
  assert.equal((await owner.get("/api/v1/admin/applications")).status, 403);
  assert.equal((await client().get("/api/v1/admin/applications")).status, 401);

  const admin = client();
  await admin.post("/api/v1/auth/login", { email: "admin@coge.test", password: "admin password" });
  const list = (await admin.get("/api/v1/admin/applications")).data.applications;
  assert.equal(list.length, 1, "one row per Instagram handle, and the bot was dropped");
  assert.equal(list[0].instagram, "kits.corner");
  assert.equal(list[0].whatsapp, "9876500000");
  assert.equal(list[0].dms_per_day, "", "unknown choices are dropped");
  assert.equal(list[0].status, "new");

  assert.equal((await admin.post(`/api/v1/admin/applications/${list[0].id}`, { status: "sold" })).status, 400);
  assert.equal((await owner.post(`/api/v1/admin/applications/${list[0].id}`, { status: "contacted" })).status, 403);
  assert.equal((await admin.post(`/api/v1/admin/applications/${list[0].id}`, { status: "contacted" })).data.application.status, "contacted");
});

test("monthly conversations: one per customer per 24 hours; plans, admin and alerts", async () => {
  const owner = client();
  await owner.post("/api/v1/auth/signup", { email: "usage@shop.test", password: "usage password", shop_name: "Busy Shop" });
  const shopId = (await owner.get("/api/v1/me")).data.shop.id;
  const MS = "(date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')";
  const conv = async (ext, channel = "instagram") =>
    (await db.one("insert into conversations (shop_id, channel, external_id) values ($1, $2, $3) returning id", [shopId, channel, ext])).id;
  const msg = (c, hours, sender = "customer") =>
    db.query(`insert into messages (shop_id, conversation_id, direction, sender, created_at) values ($1, $2, $3, $4, ${MS} + ($5 || ' hours')::interval)`, [shopId, c, sender === "customer" ? "in" : "out", sender, String(hours)]);

  const a = await conv("a");
  await msg(a, 1); await msg(a, 1.5, "bot"); await msg(a, 2); await msg(a, 40); // two conversations
  await msg(await conv("b"), 3);                                                // one
  await msg(await conv("t", "test"), 3);                                        // test chat: none
  const d = await conv("d");
  await msg(d, -2); await msg(d, 5);                                             // started last month: none
  const e = await conv("e");
  await msg(e, -30); await msg(e, 1);                                            // new this month: one

  let usage = (await owner.get("/api/v1/stats")).data.usage;
  assert.deepEqual(usage, { plan: null, plan_label: null, limit: null, used: 4 });

  const admin = client();
  await admin.post("/api/v1/auth/login", { email: "admin@coge.test", password: "admin password" });
  assert.equal((await owner.get("/api/v1/admin/shops")).status, 403);
  assert.equal((await owner.post(`/api/v1/admin/shops/${shopId}/plan`, { plan: "growth" })).status, 403);
  assert.equal((await admin.post(`/api/v1/admin/shops/${shopId}/plan`, { plan: "platinum" })).status, 400);
  assert.equal((await admin.post(`/api/v1/admin/shops/${shopId}/plan`, { plan: "starter" })).status, 200);
  const row = (await admin.get("/api/v1/admin/shops")).data.shops.find((s) => s.id === shopId);
  assert.equal(row.used, 4);
  assert.equal(row.limit, 1000);
  assert.equal(row.email, "usage@shop.test");
  usage = (await owner.get("/api/v1/stats")).data.usage;
  assert.equal(usage.plan_label, "Starter");

  // 800 customers → 80% alert, once
  const bulk = async (from, count) => {
    await db.query(`insert into conversations (shop_id, channel, external_id) select $1, 'instagram', 'bulk' || g from generate_series($2::int, $3::int) g`, [shopId, from, from + count - 1]);
    await db.query(`insert into messages (shop_id, conversation_id, direction, sender, created_at)
      select shop_id, id, 'in', 'customer', ${MS} + interval '6 hours' from conversations where shop_id = $1 and external_id like 'bulk%' and id not in (select conversation_id from messages)`, [shopId]);
  };
  await bulk(1, 796);
  const alerts = async () => (await owner.get("/api/v1/alerts")).data.alerts.filter((x) => /conversations/.test(x.title));
  await app.checkUsage();
  assert.equal((await alerts()).length, 1);
  assert.match((await alerts())[0].title, /80%/);
  await app.checkUsage();
  assert.equal((await alerts()).length, 1, "not repeated");

  await bulk(797, 200);
  await app.checkUsage();
  const all = await alerts();
  assert.equal(all.length, 2);
  assert.match(all[0].title, /reached this month's 1,000/);
  assert.equal((await owner.get("/api/v1/stats")).data.usage.used, 1000);
});

test("invite links: work once without the invite code, set the plan, expire and can be cancelled", async () => {
  config.signupCode = "shared-secret";
  try {
    const admin = client();
    await admin.post("/api/v1/auth/login", { email: "admin@coge.test", password: "admin password" });
    const stranger = client();
    assert.equal((await stranger.post("/api/v1/admin/invites", { shop_name: "X" })).status, 401);
    const owner = client();
    await owner.post("/api/v1/auth/login", { email: "plain@shop.test", password: "plain password" });
    assert.equal((await owner.post("/api/v1/admin/invites", { shop_name: "X" })).status, 403, "only admins make invites");
    assert.equal((await admin.post("/api/v1/admin/invites", { plan: "platinum" })).status, 400);

    // without an invite, the shared code is still needed
    assert.equal((await client().post("/api/v1/auth/signup", { email: "nocode@shop.test", password: "long password", shop_name: "No Code" })).status, 403);

    // from an application: shop name filled in, application moves along
    const app = (await admin.get("/api/v1/admin/applications")).data.applications[0];
    const made = await admin.post("/api/v1/admin/invites", { application_id: app.id, plan: "founding" });
    assert.equal(made.status, 200);
    const inv = made.data.invite;
    assert.equal(inv.shop_name, "Kits Corner");
    assert.equal(inv.application.whatsapp, "9876500000");
    const token = inv.url.match(/#join=([\w-]+)$/)[1];
    assert.ok(inv.url.startsWith("https://shop.test/app/#join="));
    assert.equal((await client().get(`/api/v1/invites/${token}`)).data.shop_name, "Kits Corner");
    assert.equal((await client().get("/api/v1/invites/not-a-real-token-at-all-xx")).status, 404);

    const shop = client();
    const joined = await shop.post("/api/v1/auth/signup", { email: "kits@shop.test", password: "long password", shop_name: "Kits Corner", invite: token });
    assert.equal(joined.status, 200, "an invite replaces the shared code");
    const me = (await shop.get("/api/v1/stats")).data;
    assert.equal(me.usage.plan, "founding", "the shop starts on the invite's plan");
    assert.equal((await admin.get("/api/v1/admin/applications")).data.applications.find((a) => a.id === app.id).status, "trial");

    // used once: the link stops working, even with a different email
    assert.equal((await client().get(`/api/v1/invites/${token}`)).status, 410);
    const again = await client().post("/api/v1/auth/signup", { email: "other@shop.test", password: "long password", shop_name: "Other", invite: token });
    assert.equal(again.status, 410);
    assert.equal((await client().post("/api/v1/auth/login", { email: "other@shop.test", password: "long password" })).status, 401, "no account was made");
    const used = (await admin.get("/api/v1/admin/invites")).data.invites.find((i) => i.id === inv.id);
    assert.equal(used.status, "used");
    assert.equal(used.used_by_email, "kits@shop.test");
    assert.equal(used.url, null, "used links aren't shown again");

    // an email that's taken doesn't burn the invite
    const spare = (await admin.post("/api/v1/admin/invites", { shop_name: "Spare" })).data.invite;
    const spareToken = spare.url.split("#join=")[1];
    assert.equal(spare.plan, null);
    assert.equal((await client().post("/api/v1/auth/signup", { email: "kits@shop.test", password: "long password", shop_name: "Spare", invite: spareToken })).status, 409);
    assert.equal((await client().get(`/api/v1/invites/${spareToken}`)).status, 200);

    // cancelled
    assert.equal((await admin.del(`/api/v1/admin/invites/${spare.id}`)).status, 200);
    assert.equal((await client().get(`/api/v1/invites/${spareToken}`)).status, 410);
    assert.equal((await client().post("/api/v1/auth/signup", { email: "spare@shop.test", password: "long password", shop_name: "Spare", invite: spareToken })).status, 410);

    // expired
    const old = (await admin.post("/api/v1/admin/invites", { shop_name: "Old" })).data.invite;
    await db.query("update invites set expires_at = now() - interval '1 minute' where id = $1", [old.id]);
    assert.equal((await client().post("/api/v1/auth/signup", { email: "old@shop.test", password: "long password", shop_name: "Old", invite: old.url.split("#join=")[1] })).status, 410);
    assert.equal((await admin.get("/api/v1/admin/invites")).data.invites.find((i) => i.id === old.id).status, "expired");
  } finally {
    delete config.signupCode;
  }
});

test("AI usage: counts requests per day by source, limit hits, admins only", async () => {
  const admin = client();
  await admin.post("/api/v1/auth/login", { email: "admin@coge.test", password: "admin password" });
  const owner = client();
  await owner.post("/api/v1/auth/login", { email: "plain@shop.test", password: "plain password" });
  assert.equal((await owner.get("/api/v1/admin/ai-usage")).status, 403);

  const before = (await admin.get("/api/v1/admin/ai-usage")).data.today;
  meterGemini("shops", "/models/gemini-x-lite:generateContent", 200);
  meterGemini("shops", "/models/gemini-x-lite:generateContent", 200);
  meterGemini("shops", "/models/gemini-x-lite:generateContent", 429);
  meterGemini("shops", "/models", 200); // listing models isn't a request to the AI
  meterGemini("demo", "/models/gemini-x-lite:generateContent", 200);
  aiMeter.record({ source: "shops", model: "claude-test", ok: false, status: 500 });
  meterGemini("startup", "/models/gemini-x-pro:generateContent", 429); // a model this key can't use
  await new Promise((r) => setTimeout(r, 200));

  const d = (await admin.get("/api/v1/admin/ai-usage")).data;
  assert.equal(d.today.requests - before.requests, 6);
  assert.equal(d.today.shops - before.shops, 4);
  assert.equal(d.today.demo - before.demo, 1);
  assert.equal(d.today.limit_hits - before.limit_hits, 1, "startup checks aren't limit hits");
  assert.equal(d.today.startup - before.startup, 1);
  assert.equal(d.today.errors - before.errors, 2);
  assert.equal(d.days.length, 7);
  assert.equal(d.days[6].requests, d.today.requests, "the last bar is today");
});
