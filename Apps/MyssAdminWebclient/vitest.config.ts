import path from "node:path";
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import react from "@vitejs/plugin-react";

import { pdfjsAssets } from "../MyssWebCommon/pdfjsAssets.ts";

const alias = {
    "@": path.resolve(__dirname, "src"),
};

export default defineConfig({
    plugins: [react()],
    resolve: { alias },
    test: {
        coverage: {
            provider: "v8",
            reporter: ["text", ["lcov", { projectRoot: "../../" }]],
        },
        projects: [
            {
                resolve: { alias },
                test: {
                    name: "unit",
                    include: ["**/*.unit.{test,spec}.ts"],
                    environment: "node",
                },
            },
            {
                plugins: [react(), pdfjsAssets()],
                resolve: { alias },
                // Pre-bundle deps Vite would otherwise discover mid-run and reload the browser for;
                // pdf.js is reached only through a dynamic import.
                optimizeDeps: { include: ["react-router/dom", "pdfjs-dist"] },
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
