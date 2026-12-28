import { defineConfig } from "astro/config";
import react from "@astrojs/react";

// Built to dist/ and served by ../server.mjs at /admin/, or on its own address (ADMIN_URL).
// `npm run dev` proxies the API to a local Shopkeep server.
export default defineConfig({
  base: "/admin",
  outDir: "./dist",
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: { server: { proxy: { "/api": process.env.SHOPKEEP_URL || "http://localhost:3033" } } },
});
