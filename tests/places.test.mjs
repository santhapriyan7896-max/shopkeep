// "Use my location": naming a GPS position, and what is sent to OpenStreetMap.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb } from "../src/db.mjs";
import { createApp } from "../src/app.mjs";
import { makePlaces, placeName } from "../src/places.mjs";

const KOLATHUR = { hamlet: "Merkuthottam", town: "Kolathur", county: "Mettur", state_district: "Salem", state: "Tamil Nadu" };
let server, base, db, app, cookie;
let asked = [];
let answer = () => Response.json({ address: KOLATHUR });

before(async () => {
  db = await openDb();
  app = createApp({
    db, ai: null, log: { error() {}, warn() {}, log() {} },
    fetchImpl: async (url) => (asked.push(new URL(url)), answer()),
    config: { appSecret: "p".repeat(40), publicUrl: "http://shop.test", signupCode: "letmein", jobs: false },
  });
  server = http.createServer(async (req, res) => {
    if (!(await app.handle(req, res, new URL(req.url, "http://x")))) res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}/api/v1`;
  const r = await post("/auth/signup", { email: "a@shop.test", password: "long-enough-1", shop_name: "Test", name: "A", signup_code: "letmein" });
  assert.equal(r.status, 200, await r.clone().text());
  cookie = r.headers.get("set-cookie").split(";")[0];
});
after(async () => {
  app.close();
  server.close();
  await db.close();
});
const post = (path, body, headers = cookie ? { Cookie: cookie } : {}) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

test("names the area the way a customer would", () => {
  assert.equal(placeName(KOLATHUR), "Kolathur, Salem");
  assert.equal(placeName({ suburb: "Versova", neighbourhood: "Shastri Nagar", city: "Mumbai" }), "Versova, Mumbai");
  assert.equal(placeName({ neighbourhood: "Mahatma Gandhi Nagar", suburb: "Zone 6 Thiru. Vi. Ka. Nagar", city: "Chennai" }), "Mahatma Gandhi Nagar, Chennai");
  assert.equal(placeName({ suburb: "Arisipalayam", county: "Salem West", state_district: "Salem" }), "Arisipalayam, Salem");
  assert.equal(placeName({ town: "Salem", state_district: "Salem District" }), "Salem");
  assert.equal(placeName(undefined), "");
});

test("sends a rounded position, and remembers the answer", async () => {
  const r = await post("/location", { latitude: 11.8401234, longitude: 77.7401234 });
  assert.deepEqual([r.status, await r.json()], [200, { name: "Kolathur, Salem" }]);
  assert.deepEqual([asked[0].searchParams.get("lat"), asked[0].searchParams.get("lon")], ["11.840", "77.740"]);
  await post("/location", { latitude: 11.8402, longitude: 77.7399 });
  assert.equal(asked.length, 1);
});

test("refuses strangers and bad positions", async () => {
  asked = [];
  assert.equal((await post("/location", { latitude: 1, longitude: 1 }, {})).status, 401);
  for (const body of [{}, { latitude: "11", longitude: 77 }, { latitude: 91, longitude: 0 }, { latitude: null, longitude: null }]) assert.equal((await post("/location", body)).status, 400);
  assert.equal(asked.length, 0);
});

test("asks the owner to type it when the lookup fails", async () => {
  answer = () => new Response("busy", { status: 503 });
  const r = await post("/location", { latitude: 20, longitude: 80 });
  assert.equal(r.status, 502);
  assert.match((await r.json()).error, /Type it instead/);
});

test("spaces lookups out, and doesn't let a queue build up", async () => {
  const times = [];
  const nameOf = makePlaces({ gapMs: 40, fetchImpl: async () => (times.push(Date.now()), Response.json({ address: KOLATHUR })) });
  const all = await Promise.allSettled([1, 2, 3, 4, 5, 6].map((n) => nameOf(n, n)));
  assert.equal(all.filter((a) => a.status === "rejected").length, 1);
  assert.equal(times.length, 5);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 35);
});
