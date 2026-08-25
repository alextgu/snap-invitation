import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import vinext from "vinext";
import { defineConfig } from "vite";

const isTest = process.env.VITEST === "true";

export default defineConfig({
  esbuild: isTest ? { jsx: "automatic" } : undefined,
  plugins: isTest
    ? [react()]
    : [
        vinext(),
        cloudflare({
          viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        }),
      ],
  // @ts-expect-error Vitest reads this extension to Vite's runtime config.
  test: {
    environment: "jsdom",
    setupFiles: ["@testing-library/jest-dom/vitest"],
  },
});
