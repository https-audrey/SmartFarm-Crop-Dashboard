import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The dev server proxies /api to the Express backend, so the React code can
// simply call fetch("/api/...") without CORS problems.
// (The backend also enables CORS, so a direct http://localhost:3001 call works too.)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://localhost:3001", changeOrigin: true } },
  },
  test: { globals: true },
});
