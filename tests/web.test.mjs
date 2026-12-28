// The React owner app is served from its committed build, so the build must be up to date.
import { test } from "node:test";
import assert from "node:assert/strict";
import { builtStamp, sourceStamp } from "../web/stamp.mjs";

test("the built owner app matches its source", () => {
  assert.equal(builtStamp(), sourceStamp(), "The owner app's source changed. Run: npm run web:build");
});
