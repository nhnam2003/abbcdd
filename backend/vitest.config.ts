import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@app/common": resolve(__dirname, "libs/common/src"),
      "@app/auth": resolve(__dirname, "libs/auth/src"),
      "@app/firebase": resolve(__dirname, "libs/firebase/src"),
      "@app/domain": resolve(__dirname, "libs/domain/src"),
    },
  },
  test: {
    include: ["libs/**/*.spec.ts"],
    environment: "node",
  },
});
