import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { GUEST, kernelCmdline } from "../../src/config.js";

test("kernel command line carries the terminal size", () => {
    assert.equal(kernelCmdline(100.9, 30), "console=ttyS0 quiet osb.cols=100 osb.rows=30");
});

test("every configured asset exists", () => {
    for (const path of [GUEST.wasm, GUEST.wasmFallback, GUEST.bios, GUEST.kernel]) {
        assert.ok(existsSync(new URL(`../../${path}`, import.meta.url)), path);
    }
});
