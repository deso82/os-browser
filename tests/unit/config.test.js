import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { GUEST, kernelCmdline } from "../../src/config.js";

test("kernel command line carries the terminal size", () => {
    assert.match(kernelCmdline(100.9, 30), / osb\.cols=100 osb\.rows=30$/);
});

test("every configured asset exists", () => {
    for (const path of [GUEST.wasm, GUEST.wasmFallback, GUEST.bios, GUEST.fsIndex, GUEST.fsFiles]) {
        assert.ok(existsSync(new URL(`../../${path}`, import.meta.url)), path);
    }
});
