import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { GUEST } from "../../src/config.js";

test("every configured asset exists", () => {
    for (const path of [GUEST.wasm, GUEST.wasmFallback, GUEST.bios, GUEST.fsIndex, GUEST.fsFiles, GUEST.manifest]) {
        assert.ok(existsSync(new URL(`../../${path}`, import.meta.url)), path);
    }
});
