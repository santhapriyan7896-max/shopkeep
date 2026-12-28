// The admin panel can live on its own address (ADMIN_URL, e.g. https://admin.example.com).
// That address serves only the panel; without ADMIN_URL the panel is at /admin/.
// Returns { file } to serve, { redirect }, { deny: true }, or null for "not our business".
const ASSETS = /^\/(admin\/[\w-]+\.(js|css)|app\/(app\.css|sheet\.js)|shopkeep-logo\.svg)$/;
const API = /^\/api\/v1\/(auth\/(login|logout)|me|config|admin\/[\w/-]+)$/;

export function adminRoute(hostHeader, pathname, adminUrl) {
  const host = String(hostHeader || "").toLowerCase();
  if (adminUrl && host === adminUrl.host) {
    if (pathname === "/" || pathname === "/admin/" || pathname === "/admin") return { file: "/admin/index.html" };
    if (ASSETS.test(pathname) || API.test(pathname)) return { file: pathname };
    return { deny: true };
  }
  if (pathname === "/admin" || pathname === "/admin/" || pathname === "/admin/index.html") return adminUrl ? { redirect: adminUrl.origin + "/" } : pathname === "/admin" ? { redirect: "/admin/" } : { file: "/admin/index.html" };
  return null;
}
export function parseAdminUrl(v) {
  if (!v) return null;
  try {
    return new URL(/^https?:\/\//.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
}
