// "Continue with Google": sign-in, sign-up with invites, connecting a password account,
// the admin panel's own address, and replies that must be refused.
//
//   npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb } from "../src/db.mjs";
import { createApp } from "../src/app.mjs";
import { adminRoute } from "../src/admin-host.mjs";

const ADMIN_HOST = "admin.shop.test";
let server, port, db, app;
let claims = {}; // what "Google" says about the person signing in
let tokenRequests = [];
let googleDown = false;

async function fakeGoogle(url, opts) {
  assert.equal(String(url), "https://oauth2.googleapis.com/token");
  tokenRequests.push(Object.fromEntries(new URLSearchParams(opts.body)));
  if (googleDown) return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
  const jwt = ["{}", JSON.stringify(claims), "sig"].map((p) => Buffer.from(p).toString("base64url")).join(".");
  return new Response(JSON.stringify({ id_token: jwt }), { status: 200 });
}

before(async () => {
  db = await openDb();
  app = createApp({
    db, ai: null, fetchImpl: fakeGoogle,
    log: { error() {}, warn() {}, log() {} },
    config: { appSecret: "g".repeat(40), publicUrl: "https://shop.test", adminUrl: `https://${ADMIN_HOST}/`, adminEmails: "boss@coge.test", signupCode: "letmein", googleClientId: "client-1", googleClientSecret: "secret-1", jobs: false },
  });
  server = http.createServer(async (req, res) => {
    if (!(await app.handle(req, res, new URL(req.url, "http://x")))) res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});
after(async () => {
  app.close();
  server.close();
  await db.close();
});

let ipSeq = 0;
// A browser: keeps cookies, doesn't follow redirects. (node:http, because fetch can't set Host.)
function browser(host = "shop.test") {
  const jar = {};
  const ip = `10.2.0.${++ipSeq}`;
  const call = (method, path, body) =>
    new Promise((resolve, reject) => {
      const req = http.request({ port, method, path, headers: { Host: host, "X-Forwarded-For": ip, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "), ...(body ? { "Content-Type": "application/json" } : {}) } }, async (res) => {
        let text = "";
        for await (const c of res) text += c;
        for (const c of res.headers["set-cookie"] || []) {
          const [, k, v] = c.match(/^([^=]+)=([^;]*)/);
          if (/Max-Age=0/.test(c)) delete jar[k];
          else jar[k] = v;
        }
        resolve({ status: res.statusCode, location: res.headers.location, cookies: res.headers["set-cookie"] || [], data: text ? JSON.parse(text) : null });
      });
      req.on("error", reject);
      req.end(body ? JSON.stringify(body) : undefined);
    });
  const b = { jar, get: (p) => call("GET", p), post: (p, x = {}) => call("POST", "/api/v1" + p, x), me: () => call("GET", "/api/v1/me") };
  // Clicks the button and comes back from Google as `who`; `tamper` changes what comes back.
  b.google = async (who, { query = "", tamper = {}, state } = {}) => {
    const go = await b.get("/auth/google/start" + query);
    const q = new URL(go.location).searchParams;
    claims = { iss: "https://accounts.google.com", aud: "client-1", exp: Date.now() / 1000 + 3600, nonce: q.get("nonce"), email_verified: true, name: "Kavya", ...who, ...tamper };
    return b.get(`/auth/google/callback?code=abc&state=${encodeURIComponent(state ?? q.get("state"))}`);
  };
  return b;
}
const kavya = { sub: "g-kavya", email: "Kavya@gmail.com" };
const signUp = (b, email, password = "a long password") => b.post("/auth/signup", { email, password, shop_name: "Shop", signup_code: "letmein" });

test("the button sends people to Google with the right details", async () => {
  const b = browser();
  assert.equal((await b.get("/api/v1/config")).data.google, true);
  const go = await b.get("/auth/google/start");
  const u = new URL(go.location);
  assert.equal(go.status, 302);
  assert.equal(u.origin + u.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.deepEqual([u.searchParams.get("client_id"), u.searchParams.get("redirect_uri"), u.searchParams.get("scope")], ["client-1", "https://shop.test/auth/google/callback", "openid email profile"]);
  assert.match(go.cookies[0], /^sk_google=.*HttpOnly; SameSite=Lax; .*Secure/);
  assert.ok(!go.location.includes("secret-1"));
});

test("new shop: asks for a name and the invite code, then signs in directly next time", async () => {
  const b = browser();
  assert.equal((await b.google(kavya)).location, "/app/#google=signup");
  assert.equal(tokenRequests.at(-1).redirect_uri, "https://shop.test/auth/google/callback");
  assert.equal((await b.me()).status, 401, "not signed in before the last step");
  assert.deepEqual((await b.get("/api/v1/auth/google/pending")).data, { step: "signup", email: "kavya@gmail.com", name: "Kavya", shop_name: "", code_required: true });
  assert.equal((await b.post("/auth/google/signup", { shop_name: "Kavya Sarees" })).status, 403, "the invite code still counts");
  assert.equal((await b.post("/auth/google/signup", { shop_name: "", signup_code: "letmein" })).status, 400);
  assert.equal((await b.post("/auth/google/signup", { shop_name: "Kavya Sarees", signup_code: "letmein" })).status, 200);
  const me = (await b.me()).data;
  assert.deepEqual([me.user.email, me.user.google, me.user.has_password, me.shop.name], ["kavya@gmail.com", true, false, "Kavya Sarees"]);
  assert.equal(b.jar.sk_google, undefined, "nothing left over");
  assert.equal((await b.post("/auth/google/signup", { shop_name: "Again", signup_code: "letmein" })).status, 410);

  // Another device, and the address on the Google account has changed since: same person.
  const phone = browser();
  assert.equal((await phone.google({ ...kavya, email: "new-address@gmail.com" })).location, "/app/");
  assert.equal((await phone.me()).data.shop.name, "Kavya Sarees");
});

test("a Google-only account has no password anyone can guess, and can set one", async () => {
  for (const password of ["", "none", "none$"]) assert.equal((await browser().post("/auth/login", { email: "kavya@gmail.com", password })).status, 401);
  const b = browser();
  await b.google(kavya);
  assert.equal((await b.post("/auth/password", { new_password: "short" })).status, 400);
  assert.equal((await b.post("/auth/password", { new_password: "kavya password" })).status, 200);
  assert.equal((await b.me()).data.user.has_password, true);
  assert.equal((await b.post("/auth/password", { new_password: "another password" })).status, 400, "from now on the current one is needed");
  assert.equal((await browser().post("/auth/login", { email: "kavya@gmail.com", password: "kavya password" })).status, 200);
  assert.equal((await browser().google(kavya)).location, "/app/", "Google still works");
});

test("an invite link works through Google, once, and starts the trial", async () => {
  const boss = browser();
  await signUp(boss, "boss@coge.test");
  const inv = (await boss.post("/admin/invites", { shop_name: "Kovai Kicks", plan: "founding" })).data.invite;
  const token = inv.url.split("#join=")[1];
  const b = browser();
  await b.google({ sub: "g-arun", email: "arun@gmail.com" }, { query: `?invite=${token}` });
  const p = (await b.get("/api/v1/auth/google/pending")).data;
  assert.deepEqual([p.step, p.shop_name, p.code_required], ["signup", "Kovai Kicks", false]);
  assert.equal((await b.post("/auth/google/signup", { shop_name: "Kovai Kicks" })).status, 200);
  assert.equal((await b.me()).data.shop.billing.status, "trial");
  const second = browser();
  await second.google({ sub: "g-ravi", email: "ravi@gmail.com" }, { query: `?invite=${token}` });
  assert.equal((await second.post("/auth/google/signup", { shop_name: "Free ride" })).status, 410);
});

test("an email with a password account: Google alone doesn't open it, the password connects it once", async () => {
  await signUp(browser(), "meena@gmail.com", "meena password");
  const b = browser();
  const meena = { sub: "g-meena", email: "meena@gmail.com" };
  assert.equal((await b.google(meena)).location, "/app/#google=link");
  assert.equal((await b.me()).status, 401);
  assert.equal((await b.post("/auth/google/signup", { shop_name: "Second", signup_code: "letmein" })).status, 410, "can't be turned into a sign-up");
  assert.equal((await b.post("/auth/google/link", { password: "wrong" })).status, 400);
  assert.equal((await b.post("/auth/google/link", { password: "meena password" })).status, 200);
  assert.equal((await b.me()).data.user.google, true);
  assert.equal((await browser().google(meena)).location, "/app/", "straight in from now on");
  assert.equal((await browser().post("/auth/login", { email: "meena@gmail.com", password: "meena password" })).status, 200, "the password still works");
});

test("replies that must be refused", async () => {
  const refused = async (opts, word, who = kavya) => {
    const b = browser();
    assert.equal((await b.google(who, opts)).location, `/app/#google=${word}`, JSON.stringify(opts));
    assert.equal((await b.me()).status, 401);
    assert.equal((await b.get("/api/v1/auth/google/pending")).status, 410);
  };
  await refused({ state: "someone-elses" }, "expired");
  for (const tamper of [{ aud: "another-app" }, { iss: "https://evil.test" }, { nonce: "old" }, { exp: 1000 }, { email_verified: false }, { sub: "" }]) await refused({ tamper }, "failed");
  googleDown = true;
  await refused({}, "failed");
  googleDown = false;

  // A callback opened in a browser that never clicked the button (a link sent by an attacker).
  const attacker = browser();
  const state = new URL((await attacker.get("/auth/google/start")).location).searchParams.get("state");
  const victim = browser();
  assert.equal((await victim.get(`/auth/google/callback?code=abc&state=${state}`)).location, "/app/#google=expired");
  assert.equal((await victim.me()).status, 401);

  const b = browser();
  const q = new URL((await b.get("/auth/google/start")).location).searchParams;
  assert.equal((await b.get(`/auth/google/callback?error=access_denied&state=${q.get("state")}`)).location, "/app/#google=cancelled");
  // The waiting cookie is no session, and a made-up one is nothing at all.
  await b.google({ sub: "g-new", email: "new@gmail.com" });
  const fake = browser();
  fake.jar.sk_session = b.jar.sk_google;
  assert.equal((await fake.me()).status, 401);
  fake.jar.sk_google = b.jar.sk_google.slice(0, -3) + "abc";
  assert.equal((await fake.get("/api/v1/auth/google/pending")).status, 410);
});

test("the admin panel signs in on its own address, admins only", async () => {
  const b = browser(ADMIN_HOST);
  const u = new URL((await b.get("/auth/google/start")).location);
  assert.equal(u.searchParams.get("redirect_uri"), `https://${ADMIN_HOST}/auth/google/callback`);
  assert.equal((await b.google({ sub: "g-stranger", email: "stranger@gmail.com" })).location, "/#google=noaccount", "no accounts are made from the panel");
  assert.equal((await b.google({ sub: "g-boss", email: "boss@coge.test" })).location, "/#google=link");
  assert.equal((await b.post("/auth/google/link", { password: "a long password" })).status, 200);
  assert.equal((await b.get("/api/v1/admin/shops")).status, 200);
  const again = browser(ADMIN_HOST);
  assert.equal((await again.google({ sub: "g-boss", email: "boss@coge.test" })).location, "/");

  const owner = browser(ADMIN_HOST);
  await owner.google(kavya);
  assert.equal((await owner.get("/api/v1/admin/shops")).status, 403, "a shop owner gets nothing here");

  const url = new URL(`https://${ADMIN_HOST}`);
  for (const p of ["/auth/google/start", "/auth/google/callback", "/api/v1/auth/google/link", "/api/v1/auth/google/pending"]) assert.deepEqual(adminRoute(ADMIN_HOST, p, url), { file: p });
  for (const p of ["/api/v1/auth/google/signup", "/auth/instagram/callback", "/auth/google/x"]) assert.deepEqual(adminRoute(ADMIN_HOST, p, url), { deny: true });
});

test("without Google keys there's no button and no route", async () => {
  const plain = createApp({ db, ai: null, log: { error() {}, warn() {}, log() {} }, config: { appSecret: "g".repeat(40), publicUrl: "https://shop.test", jobs: false } });
  const ask = async (path) => {
    let code, body;
    const res = { writeHead: (c) => (code = c), end: (t) => (body = JSON.parse(t)), headersSent: false };
    await plain.handle({ method: "GET", headers: {}, socket: {} }, res, new URL(path, "http://x"));
    return { code, body };
  };
  assert.equal((await ask("/api/v1/config")).body.google, false);
  assert.equal((await ask("/auth/google/start")).code, 404);
  plain.close();
});
