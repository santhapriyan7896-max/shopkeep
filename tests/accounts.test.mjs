// Password change and admin reset links.
//
//   npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb } from "../src/db.mjs";
import { createApp } from "../src/app.mjs";

let server, base, db, app;
before(async () => {
  db = await openDb();
  app = createApp({
    db,
    ai: null,
    log: { error() {}, warn() {}, log() {} },
    config: { appSecret: "a".repeat(40), publicUrl: "https://shop.test", adminEmails: "Admin@coge.test", jobs: false },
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
  return { get: (p) => call("GET", p), post: (p, b = {}) => call("POST", p, b) };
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
