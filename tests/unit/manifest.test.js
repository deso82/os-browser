import assert from "node:assert/strict";
import { test } from "node:test";
import { parseManifest } from "../../src/vm/manifest.js";

test("only snapshots of this site are accepted", () => {
    const state = "debian/state-0123abcd.bin.zst";
    assert.deepEqual(parseManifest({ schema: 1, state }), { state });
    for (const bad of [null, {}, { schema: 2, state }, { schema: 1, state: "https://example.com/x" }]) {
        assert.throws(() => parseManifest(bad));
    }
});
