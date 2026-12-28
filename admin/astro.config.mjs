import { defineConfig } from "astro/config";
import react from "@astrojs/react";

// Built to dist/ and served by ../server.mjs at /admin/, or on its own address (ADMIN_URL).
// `npm run dev` proxies the API to a local Shopkeep server.
export default defineConfig({
  base: "/admin",
  outDir: "./dist",
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    // The panel uses the owner app's look and parts (../web/src). One copy of each package for both.
    resolve: { dedupe: ["react", "react-dom", "@astryxdesign/core", "@astryxdesign/theme-neutral", "@stylexjs/stylex", "lucide-react"] },
    server: { proxy: { "/api": process.env.SHOPKEEP_URL || "http://localhost:3033" } },
  },
});
