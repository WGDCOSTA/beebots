import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const engine = process.env.ENGINE_URL ?? "http://127.0.0.1:8080";
const arena = process.env.ARENA_URL ?? "http://127.0.0.1:8090";
const b3 = process.env.B3_URL ?? "http://127.0.0.1:8095";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/arena": { target: arena, changeOrigin: false },
      // The B3 engine only answers to its own address.
      "/b3/": { target: b3, changeOrigin: true, headers: { origin: b3 } },
      ...Object.fromEntries(["/events", "/snapshot", "/history", "/equity", "/visit", "/health", "/profile", "/bee-image", "/setup", "/hive", "/lab", "/hive-mind", "/admin", "/chat", "/visitors"].map((p) => [p, { target: engine, changeOrigin: false }])),
      // the Farmer's log and painted portrait, not his drawn one (public/farmer.svg)
      "^/farmer(-image)?(\\?.*)?$": { target: engine, changeOrigin: false },
    },
  },
  build: { outDir: "dist", sourcemap: false, target: "es2022" },
});
