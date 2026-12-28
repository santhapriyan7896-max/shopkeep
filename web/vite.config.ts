import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The React owner app. `npm run web` serves it here with live reload and passes
// API calls to the Shopkeep server, so `npm start` must be running too.
export default defineConfig(({ command, isPreview }) => ({
  base: command === "build" || isPreview ? "/app/" : "/", // the server shows the built app at /app/
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  server: {
    port: 5173,
    // Only what the app needs: the repo root also holds .env and .data/.
    fs: { allow: [".", "../app", "../node_modules"].map((p) => fileURLToPath(new URL(p, import.meta.url))) },
    proxy: Object.fromEntries(["/api", "/auth"].map((p) => [p, `http://localhost:${process.env.PORT || 3033}`])),
  },
  build: { outDir: "dist", emptyOutDir: true },
}));
