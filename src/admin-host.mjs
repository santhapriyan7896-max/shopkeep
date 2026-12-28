// The admin panel can live on its own address (ADMIN_URL, e.g. https://admin.example.com).
// That address serves only the panel; without ADMIN_URL the panel is at /admin/.
// Returns { file } to serve, { redirect }, { deny: true }, or null for "not our business".
// The panel is built by Astro into admin/dist (see admin/package.json).
const PAGE = /^\/admin(\/|\/index\.html)?$/;
const ASSET = /^\/admin\/(_astro\/[\w.-]+\.(?:js|css|woff2|svg))$/;
const API = /^\/(api\/v1\/(auth\/(login|logout|google\/(pending|link))|me|config|admin\/[\w/-]+)|auth\/google\/(start|callback))$/;
const INDEX = "/admin/dist/index.html";

export function adminRoute(hostHeader, pathname, adminUrl) {
  const own = !!adminUrl && String(hostHeader || "").toLowerCase() === adminUrl.host;
  const asset = ASSET.exec(pathname);
  // Asset names contain a hash of their content, so browsers may keep them.
  if (asset) return { file: `/admin/dist/${asset[1]}`, immutable: true };
  if (own) {
    if (pathname === "/" || PAGE.test(pathname)) return { file: INDEX };
    return API.test(pathname) || pathname === "/shopkeep-logo.svg" ? { file: pathname } : { deny: true };
  }
  if (PAGE.test(pathname)) return adminUrl ? { redirect: adminUrl.origin + "/" } : { file: INDEX };
  return pathname.startsWith("/admin/") ? { deny: true } : null;
}
export function parseAdminUrl(v) {
  if (!v) return null;
  try {
    return new URL(/^https?:\/\//.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
}
