import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { gzipSync } from "node:zlib";

const root = new URL("../../", import.meta.url);

test("the page's own scripts and styles stay small", async () => {
    const sources = (await readdir(new URL("src/", root), { recursive: true }))
        .filter(name => /\.(js|css)$/.test(name)).map(name => `src/${name}`);
    const files = [...sources, "index.html", "sw.js", "vendor/xterm/xterm.mjs", "vendor/xterm/xterm.css",
        "vendor/xterm/addon-fit.mjs", "vendor/trystero/trystero.mjs"];
    let total = 0;
    for (const file of files) total += gzipSync(await readFile(new URL(file, root))).length;
    assert.ok(total < 300_000, `${Math.round(total / 1000)} KB gzipped`);
});
