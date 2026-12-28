// A sheet of leads (CSV, or cells copied from Google Sheets) → what the import API takes.
import { parseTable } from "../../../app/sheet.js";

const COLUMNS = {
  shop_name: ["shop name", "shop", "name", "business"],
  instagram: ["instagram", "handle", "instagram handle", "ig"],
  whatsapp: ["whatsapp / phone", "whatsapp", "phone", "mobile", "number"],
  city: ["city", "location", "place"],
  sells: ["sells", "category", "products"],
  status: ["status", "stage"],
  notes: ["notes", "note"],
  next_step: ["next step"],
  next_on: ["next step date", "follow up", "follow up on"],
  followers: ["followers"],
};
type Column = keyof typeof COLUMNS;

export function readLeads(text: string, statuses: string[]) {
  const [heads = [], ...rows] = parseTable(text) as string[][];
  const names = heads.map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
  const at = (c: Column) => names.findIndex((h) => COLUMNS[c].includes(h));
  if (at("shop_name") < 0 || at("instagram") < 0) throw new Error("The sheet needs a “Shop name” and an “Instagram” column.");
  return rows.map((r) => {
    const get = (c: Column) => r[at(c)] ?? "";
    const status = get("status").toLowerCase();
    return {
      shop_name: get("shop_name"),
      instagram: get("instagram"),
      whatsapp: get("whatsapp"),
      city: get("city"),
      sells: get("sells"),
      status: statuses.includes(status) ? status : "new",
      next_on: /^\d{4}-\d{2}-\d{2}$/.test(get("next_on")) ? get("next_on") : null,
      notes: [get("notes"), get("followers") && `Followers: ${get("followers")}`, get("next_step") && `Next: ${get("next_step")}`].filter(Boolean).join("\n"),
    };
  });
}
