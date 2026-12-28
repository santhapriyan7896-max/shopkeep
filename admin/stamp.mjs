// Records which source the build in dist/ was made from. tests/admin.test.mjs compares it,
// so a change that wasn't rebuilt fails the tests instead of quietly not showing up live.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SHARED = ["../app/sheet.js", "../src/billing.mjs"]; // imported by the panel

export function sourceStamp() {
  const src = fs.readdirSync(path.join(here, "src"), { recursive: true }).map((f) => "src/" + String(f).replaceAll("\\", "/"));
  const files = [...src, ...SHARED, "astro.config.mjs", "package-lock.json"].filter((f) => fs.statSync(path.join(here, f)).isFile()).sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f + "\n" + fs.readFileSync(path.join(here, f), "utf8").replaceAll("\r\n", "\n"));
  return hash.digest("hex");
}
export const builtStamp = () => fs.readFileSync(path.join(here, "dist", "source.txt"), "utf8").trim();

if (process.argv[1] === fileURLToPath(import.meta.url)) fs.writeFileSync(path.join(here, "dist", "source.txt"), sourceStamp() + "\n");
