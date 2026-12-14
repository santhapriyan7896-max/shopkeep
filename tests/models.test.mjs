// The startup model check: shared by everyone in the process, remembered for 24 hours,
// tied to the API key, and not remembered when no model answered.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { rankModels, setModelRankStore, resetModelRank } from "../gemini.mjs";

function fakeGemini(working = ["gemini-9.0-flash", "gemini-9.0-flash-lite"]) {
  const probes = [];
  const call = async (p) => {
    if (p.startsWith("/models?")) return { models: ["gemini-9.0-flash", "gemini-8.5-flash", "gemini-9.0-flash-lite"].map((id) => ({ name: "models/" + id, supportedGenerationMethods: ["generateContent"] })) };
    const id = p.match(/\/models\/([^:]+):/)[1];
    probes.push(id);
    if (!working.includes(id)) throw Object.assign(new Error("429"), { status: 429 });
    return { candidates: [] };
  };
  return { call, probes };
}
function memoryStore() {
  let value = null;
  return { get: async () => value, set: async (v) => (value = v), peek: () => value, put: (v) => (value = v) };
}

beforeEach(() => {
  resetModelRank();
  setModelRankStore(null);
});

test("one check is shared by the assistant and the demo", async () => {
  const g = fakeGemini();
  const [a, b] = await Promise.all([rankModels(g.call, "k1"), rankModels(g.call, "k1")]);
  assert.deepEqual(a, ["gemini-9.0-flash", "gemini-9.0-flash-lite"]);
  assert.deepEqual(b, a);
  assert.equal(g.probes.length, 3, "each model asked once, not once per caller");
});

test("a remembered check skips the probes after a restart, for the same key and within 24 hours", async () => {
  const store = memoryStore();
  setModelRankStore(store);
  const first = fakeGemini();
  await rankModels(first.call, "k1");
  assert.equal(first.probes.length, 3);
  assert.deepEqual(store.peek().models, ["gemini-9.0-flash", "gemini-9.0-flash-lite"]);

  resetModelRank(); // a redeploy
  const second = fakeGemini();
  assert.deepEqual(await rankModels(second.call, "k1"), ["gemini-9.0-flash", "gemini-9.0-flash-lite"]);
  assert.equal(second.probes.length, 0, "no requests spent");

  resetModelRank(); // a new API key checks again
  const third = fakeGemini();
  await rankModels(third.call, "k2");
  assert.equal(third.probes.length, 3);

  resetModelRank(); // older than a day checks again
  store.put({ ...store.peek(), at: Date.now() - 25 * 3600_000 });
  const fourth = fakeGemini();
  await rankModels(fourth.call, "k2");
  assert.equal(fourth.probes.length, 3);
});

test("if no model answers, nothing is remembered", async () => {
  const store = memoryStore();
  setModelRankStore(store);
  const g = fakeGemini([]);
  const models = await rankModels(g.call, "k1");
  assert.ok(models.length, "still returns a best guess");
  assert.equal(store.peek(), null);
});

test("the shops' assistant can run through a Gemini gateway, with a fixed model list and no startup check", async () => {
  const { makeAi } = await import("../src/ai.mjs");
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    seen.push({ url: String(url), key: opts.headers["x-goog-api-key"] });
    if (String(url).includes("gemini-3.5-flash-lite")) return new Response(JSON.stringify({ error: { message: "busy" } }), { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "Yes, L is in stock." }] } }] }), { status: 200 });
  };
  try {
    const ai = await makeAi({ GEMINI_API_KEY: "google-key", AI_GATEWAY_KEY: "gw-key", AI_GATEWAY_URL: "https://gw.example/v1beta/" });
    assert.equal(seen.length, 0, "no model probes at startup");
    assert.equal(ai.provider, "gemini");
    assert.equal(ai.via, "gw.example");
    assert.equal(ai.model, "gemini-3.5-flash-lite");
    const out = await ai.run({ system: "s", messages: [{ role: "user", content: "L available?" }], tools: [], runTool: async () => ({}) });
    assert.deepEqual(out.texts, ["Yes, L is in stock."]);
    assert.equal(ai.model, "gemini-3.1-flash-lite", "moved to the next model when the first was busy");
    assert.ok(seen.every((s) => s.url.startsWith("https://gw.example/v1beta/models/") && s.key === "gw-key"));
  } finally {
    globalThis.fetch = realFetch;
  }
});
