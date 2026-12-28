// Records which source the build in dist/ was made from. dist/ is committed because Render
// serves it as is; tests/web.test.mjs compares the stamp, so a change that wasn't rebuilt
// fails the tests instead of quietly not showing up live. (admin/stamp.mjs does the same.)
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OTHERS = ["index.html", "vite.config.ts", "tsconfig.json", "../app/sheet.js", "../package-lock.json"];

export function sourceStamp() {
  const src = ["src", "public"].flatMap((dir) => fs.readdirSync(path.join(here, dir), { recursive: true }).map((f) => `${dir}/${String(f).replaceAll("\\", "/")}`));
  const files = [...src, ...OTHERS].filter((f) => !f.endsWith(".DS_Store") && fs.statSync(path.join(here, f)).isFile()).sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f + "\n" + fs.readFileSync(path.join(here, f), "utf8").replaceAll("\r\n", "\n"));
  return hash.digest("hex");
}
export const builtStamp = () => fs.readFileSync(path.join(here, "dist", "source.txt"), "utf8").trim();

if (process.argv[1] === fileURLToPath(import.meta.url)) fs.writeFileSync(path.join(here, "dist", "source.txt"), sourceStamp() + "\n");
