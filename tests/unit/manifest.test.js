import assert from "node:assert/strict";
import { test } from "node:test";
import { parseManifest } from "../../src/vm/manifest.js";

test("only snapshots of this site are accepted", () => {
    const terminal = { path: "debian/state-0123abcd-terminal.bin.zst", size: 5 };
    const desktop = { path: "debian/state-0123abcd-desktop.bin.zst", size: 6 };
    const good = { schema: 2, states: { terminal, desktop } };
    assert.deepEqual(parseManifest(good), { terminal, desktop });
    for (const bad of [
        null, {}, { ...good, schema: 1 }, { schema: 2, states: { terminal } },
        { schema: 2, states: { terminal, desktop: { ...desktop, path: "https://example.com/x" } } },
        { schema: 2, states: { terminal, desktop: { path: desktop.path } } },
    ]) assert.throws(() => parseManifest(bad));
});
