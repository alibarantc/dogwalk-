import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Testler aynı veritabanını kullandığı için dosyalar sırayla çalışır.
    fileParallelism: false,
    globalSetup: ["./test/global-setup.ts"],
    testTimeout: 20_000,
  },
});
