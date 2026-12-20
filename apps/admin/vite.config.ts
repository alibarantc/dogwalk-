import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Geliştirmede API isteklerini yerel sunucuya yönlendirir, CORS gerekmez.
    proxy: { "/api": process.env.API_URL ?? "http://localhost:3000" },
  },
  test: { environment: "jsdom" },
});
