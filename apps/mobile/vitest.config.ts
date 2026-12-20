import { defineConfig } from "vitest/config";

// Yalnız React Native'e bağlı olmayan modüller (API istemcisi, form yardımcıları) burada test edilir.
export default defineConfig({ test: { include: ["src/**/*.test.ts"] } });
