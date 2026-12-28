// The React owner app is served from its committed build, so the build must be up to date.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { builtStamp, sourceStamp } from "../web/stamp.mjs";

test("the built owner app matches its source", () => {
  assert.equal(builtStamp(), sourceStamp(), "The owner app's source changed. Run: npm run web:build");
});

test("the website and the owner app have the same icon", () => {
  const icon = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
  assert.equal(icon("../favicon.svg"), icon("../web/src/favicon.svg"), "Run: cp web/src/favicon.svg favicon.svg");
});

test("the website and the owner app have the same colours and font", () => {
  const css = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
  assert.equal(css("../assets/shopkeep-theme.css"), css("../web/src/theme/shopkeep.css"), "Run: cp web/src/theme/shopkeep.css assets/shopkeep-theme.css");
});

test("the built owner app can be installed", () => {
  const dist = new URL("../web/dist/", import.meta.url);
  const html = fs.readFileSync(new URL("index.html", dist), "utf8");
  assert.match(html, /<link rel="manifest" href="\/app\/manifest\.webmanifest"/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/app\/apple-touch-icon\.png"/);
  const manifest = JSON.parse(fs.readFileSync(new URL("manifest.webmanifest", dist), "utf8"));
  assert.deepEqual([manifest.start_url, manifest.scope, manifest.display], ["/app/", "/app/", "standalone"]);
  for (const { src, sizes } of [...manifest.icons, { src: "apple-touch-icon.png", sizes: "180x180" }]) {
    const png = fs.readFileSync(new URL(src, dist));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
});

test("the website's WhatsApp buttons work without scripts, and it links to the terms and privacy pages", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const booking = [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>Book (?:a|on) [^<]*<\/a>/g)].map((m) => m[1]);
  assert.ok(booking.length >= 5);
  for (const href of booking) assert.match(href, /^https:\/\/wa\.me\/91\d{10}\?text=/);
  for (const page of ["privacy.html", "terms.html"]) {
    assert.ok(html.includes(`href="/${page}"`), page);
    assert.ok(fs.existsSync(new URL(`../${page}`, import.meta.url)), page);
  }
});
