// Products ⇄ spreadsheet rows. Used by the owner app (import / export) and the tests.
//
// A sheet has one product per row. Columns (any order, names are forgiving):
//   name | category | price | sizes | description | other words | personalisation price | instagram posts | show
// price:  "599"  or  "fan 599; player 899"
// sizes:  "S 5; M 5; L 3"  (size, then units in stock). Without sizes: just the units in stock, like "12", or empty if you don't count them.
// show:   yes / no (empty = yes)

export const COLUMNS = ["name", "category", "price", "sizes", "description", "other words", "personalisation price", "instagram posts", "show"];

const ALIASES = {
  name: ["name", "product", "product name", "item", "item name", "title"],
  category: ["category", "type", "collection"],
  price: ["price", "prices", "mrp", "rate", "selling price", "price (₹)", "price (rs)"],
  sizes: ["sizes", "size", "stock", "sizes and stock", "size & stock", "sizes & stock", "size stock"],
  description: ["description", "details", "about", "desc"],
  keywords: ["other words", "keywords", "tags", "other names", "search words"],
  personalization_price: ["personalisation price", "personalization price", "personalisation", "personalization", "printing", "name printing"],
  post_urls: ["instagram posts", "post links", "instagram links", "posts", "instagram post links"],
  active: ["show", "visible", "active", "show to customers", "available"],
};

// CSV (from Excel / "Download as CSV") or tab-separated (copied cells from Google Sheets).
export function parseTable(text) {
  text = String(text || "").replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const sep = firstLine.includes("\t") ? "\t" : firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += ch;
  }
  if (cell !== "" || row.length) row.push(cell), rows.push(row);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

const amount = (s) => {
  const n = Number(String(s).replace(/[₹,\s]|rs\.?|inr/gi, ""));
  return Number.isFinite(n) && String(s).trim() !== "" ? Math.round(n) : null;
};
const splitList = (s) => String(s).split(/[;|\n]/).flatMap((p) => p.split(/,(?!\d{3}\b)/)).map((p) => p.trim()).filter(Boolean);

// "fan 599; player 899" → { fan: 599, player: 899 }; "599" → { standard: 599 }
export function parsePrices(s) {
  const text = String(s || "").trim();
  if (!text) return { error: "price is missing" };
  const single = amount(text);
  if (single != null) return { prices: { standard: single } };
  const prices = {};
  for (const part of splitList(text)) {
    const m = part.match(/^(.*?)[\s:=-]*₹?\s*([\d,]+(?:\.\d+)?)\s*$/);
    if (!m || !m[1].trim()) return { error: `can't read the price "${part}" (write it like "fan 599; player 899")` };
    prices[m[1].trim().toLowerCase()] = amount(m[2]);
  }
  return { prices };
}

// "S 5; M 5; L 3" → { sizes: { S: 5, M: 5, L: 3 } }. "12" → { sizes: {}, stock: 12 }
export function parseSizes(s) {
  const text = String(s || "").trim();
  if (!text) return { sizes: {}, stock: null };
  if (/^\d+$/.test(text)) return { sizes: {}, stock: Number(text) };
  const sizes = {};
  for (const part of splitList(text)) {
    const m = part.match(/^(.+?)[\s:=-]+(\d+)$/);
    if (!m) return { error: `size "${part}" needs a stock number (write it like "S 5; M 3", or just "12" without sizes)` };
    sizes[m[1].trim()] = Number(m[2]);
  }
  return { sizes, stock: null };
}

// Rows (first row = headings) → { products, problems }
export function rowsToProducts(rows) {
  if (rows.length < 2) return { products: [], problems: ["The sheet needs a heading row and at least one product."] };
  const heads = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
  const col = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    const i = heads.findIndex((h) => names.includes(h));
    if (i >= 0) col[field] = i;
  }
  if (col.name == null || col.price == null) return { products: [], problems: ['The sheet needs at least a "name" and a "price" column.'] };
  const products = [];
  const problems = [];
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const get = (f) => (col[f] == null ? "" : r[col[f]] || "");
    const name = get("name");
    if (!name) return problems.push(`Row ${line}: no product name, skipped.`);
    const pr = parsePrices(get("price"));
    if (pr.error) return problems.push(`Row ${line} (${name}): ${pr.error}.`);
    const sz = parseSizes(get("sizes"));
    // Under a "size" heading a lone number is more likely a size (38, 9) than a count.
    if (sz.stock != null && heads[col.sizes] === "size") return problems.push(`Row ${line} (${name}): is "${sz.stock}" a size or the stock? Write it like "UK 9 3", or name the column "stock".`);
    if (sz.error) return problems.push(`Row ${line} (${name}): ${sz.error}.`);
    const show = get("active").toLowerCase();
    // Only columns the sheet has: re-importing a sheet without e.g. "description"
    // keeps the descriptions already in Shopkeep.
    const p = { name, prices: pr.prices };
    if (col.category != null) p.category = get("category");
    if (col.description != null) p.description = get("description");
    if (col.sizes != null) Object.assign(p, sz);
    if (col.keywords != null) p.keywords = get("keywords");
    if (col.post_urls != null) p.post_urls = splitList(get("post_urls"));
    if (col.personalization_price != null) p.personalization_price = amount(get("personalization_price"));
    if (col.active != null) p.active = !["no", "n", "false", "0", "hide", "hidden"].includes(show);
    products.push(p);
  });
  return { products, problems };
}

// Products → CSV text, in the same format the import reads.
export function productsToCsv(products) {
  const q = (v) => (/[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const prices = (p) => {
    const e = Object.entries(p.prices || {});
    return e.length === 1 && e[0][0] === "standard" ? String(e[0][1]) : e.map(([k, v]) => `${k} ${v}`).join("; ");
  };
  const lines = products.map((p) =>
    [p.name, p.category || "", prices(p), Object.entries(p.sizes || {}).map(([k, v]) => `${k} ${v}`).join("; ") || (p.stock ?? ""), p.description || "", (p.keywords || []).join(", "), p.personalization_price ?? "", (p.post_urls || []).join("; "), p.active === false ? "no" : "yes"].map(q).join(","),
  );
  return [COLUMNS.join(","), ...lines].join("\r\n") + "\r\n";
}

export const TEMPLATE_ROWS = [
  { name: "Ferrari F1 Jersey 2026", category: "F1 jerseys", prices: { fan: 599, player: 899 }, sizes: { S: 5, M: 8, L: 6, XL: 3 }, description: "Breathable polyester, regular fit", keywords: ["scuderia", "leclerc", "red jersey"], personalization_price: 150, post_urls: [], active: true },
  { name: "Running Shorts", category: "Shorts", prices: { standard: 449 }, sizes: { M: 10, L: 10 }, description: "Quick-dry, zip pocket", keywords: [], personalization_price: null, post_urls: [], active: true },
  { name: "Water Bottle", category: "Accessories", prices: { standard: 299 }, sizes: {}, stock: 20, description: "750 ml, steel", keywords: ["flask"], personalization_price: null, post_urls: [], active: true },
];
