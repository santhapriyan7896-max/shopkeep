export const num = (n: number | string) => Number(n || 0).toLocaleString("en-IN");
export const rupees = (n: number | string) => "₹" + num(n);

export function ago(d: string) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return Math.floor(s / 60) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h";
  return shortDate(d);
}
export const shortDate = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const when = (d: string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Links that came from a chat or an API are only followed when they are web links.
export const safeUrl = (u?: string | null) => (/^https?:\/\//i.test(String(u || "")) ? String(u) : undefined);

// Postgres doesn't keep the order of sizes, so sort them:
// XS, S, M, L, XL, XXL, 3XL…, then numbers (UK 7, UK 8…), then anything else.
const SIZE_RANK = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL", "4XL", "5XL"];
export function sortSizes(sizes: Record<string, number> | null): [string, number][] {
  const rank = (k: string) => {
    const i = SIZE_RANK.indexOf(k.toUpperCase().replace(/\s/g, ""));
    if (i >= 0) return [0, i];
    const n = parseFloat(k.replace(/[^\d.]/g, ""));
    return Number.isFinite(n) ? [1, n] : [2, 0];
  };
  return Object.entries(sizes || {}).sort(([a], [b]) => {
    const [ga, ra] = rank(a), [gb, rb] = rank(b);
    return ga - gb || ra - rb || a.localeCompare(b);
  });
}

export function downloadCsv(filename: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  a.download = filename.replace(/[\\/:*?"<>|]/g, "");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
