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
