import { createRequire } from "node:module";
import path from "node:path";
import { normalizePath, type Plugin } from "vite";
import { viteStaticCopy, type Target } from "vite-plugin-static-copy";

const pdfjs = normalizePath(
    path.dirname(
        createRequire(import.meta.url).resolve("pdfjs-dist/package.json"),
    ),
);

function folder(name: string, ...exclude: string[]): Target {
    return {
        src: [
            `${pdfjs}/${name}/*`,
            ...exclude.map((pattern) => `!${pdfjs}/${name}/${pattern}`),
        ],
        dest: `pdfjs/${name}`,
        rename: { stripBase: true },
    };
}

/**
 * Serves pdf.js's image decoders, fonts, character maps and colour profiles
 * under `pdfjs/`, and copies them there in a build. pdf.js fetches them at run
 * time by fixed file names, so they cannot be bundled.
 */
export function pdfjsAssets(): Plugin[] {
    return viteStaticCopy({
        targets: [
            // The QuickJS engine runs PDF scripts, which the preview never loads.
            folder("wasm", "quickjs-eval.*", "LICENSE*QUICKJS"),
            folder("standard_fonts"),
            folder("cmaps"),
            folder("iccs"),
        ],
        // The package's files do not change while a server runs, and a
        // persistent watcher outlives vitest's browser server, which the
        // plugin does not recognise when it closes.
        watch: { options: { persistent: false } },
    });
}
