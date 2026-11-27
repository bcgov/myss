import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import react from "@vitejs/plugin-react";

import { pdfjsAssets } from "./pdfjsAssets.ts";

// The package is consumed as TypeScript source, so it has no build of its
// own: these suites are how its code is checked on its own, apart
// from either webclient.
export default defineConfig({
    plugins: [react()],
    test: {
        coverage: {
            provider: "v8",
            reporter: ["text", ["lcov", { projectRoot: "../../" }]],
        },
        projects: [
            {
                test: {
                    name: "unit",
                    include: ["**/*.unit.{test,spec}.ts"],
                    environment: "node",
                },
            },
            {
                plugins: [react(), pdfjsAssets()],
                // Pre-bundle deps Vite would otherwise discover mid-run: a
                // late-optimized react-query binds a second copy of React and
                // its provider fails with a null hooks dispatcher, and pdf.js
                // is only reached through a dynamic import.
                optimizeDeps: { include: ["@tanstack/react-query", "pdfjs-dist"] },
                test: {
                    name: "browser",
                    include: ["**/*.browser.{test,spec}.tsx"],
                    browser: {
                        enabled: true,
                        provider: playwright(),
                        // https://vitest.dev/config/browser/playwright
                        instances: [{ browser: "chromium" }],
                    },
                },
            },
        ],
    },
});
