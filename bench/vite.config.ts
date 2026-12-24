import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The page asks the server on 8800. While that is being written: PATCHBAY_API=http://127.0.0.1:8802 npm run dev
const api = process.env.PATCHBAY_API ?? "http://127.0.0.1:8800";
const to = { target: api, changeOrigin: true, headers: { origin: api } };

export default defineConfig({
  plugins: [react()],
  server: { host: "localhost", port: 8801, strictPort: true, proxy: { "/api": to, "/logos": to }, fs: { allow: [".."] } },
  build: { target: "es2023", assetsInlineLimit: 0, sourcemap: false },
});
