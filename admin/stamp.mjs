// Records which source the build in dist/ was made from. tests/admin.test.mjs compares it,
// so a change that wasn't rebuilt fails the tests instead of quietly not showing up live.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Files outside admin/ that the panel imports (the owner app's look and parts, billing dates…), found
// by following the imports, so a change to one of them asks for a rebuild too.
function shared(from) {
  const seen = new Set();
  const visit = (file) => {
    for (const [, spec] of fs.readFileSync(path.join(here, file), "utf8").matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
      const base = path.posix.join(path.posix.dirname(file), spec);
      const found = [base, base + ".ts", base + ".tsx"].find((f) => fs.statSync(path.join(here, f), { throwIfNoEntry: false })?.isFile());
      if (!found) throw new Error(`${file} imports ${spec}, which isn't there`);
      if (seen.has(found)) continue;
      seen.add(found);
      if (/\.(tsx?|m?js)$/.test(found)) visit(found);
    }
  };
  from.filter((f) => /\.(tsx?|astro)$/.test(f)).forEach(visit);
  return [...seen].filter((f) => f.startsWith("../"));
}

export function sourceStamp() {
  const src = fs.readdirSync(path.join(here, "src"), { recursive: true }).map((f) => "src/" + String(f).replaceAll("\\", "/"));
  const files = [...src, ...shared(src), "astro.config.mjs", "package-lock.json"].filter((f) => fs.statSync(path.join(here, f)).isFile()).sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f + "\n" + fs.readFileSync(path.join(here, f), "utf8").replaceAll("\r\n", "\n"));
  return hash.digest("hex");
}
export const builtStamp = () => fs.readFileSync(path.join(here, "dist", "source.txt"), "utf8").trim();

if (process.argv[1] === fileURLToPath(import.meta.url)) fs.writeFileSync(path.join(here, "dist", "source.txt"), sourceStamp() + "\n");
