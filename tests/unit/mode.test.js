import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMode } from "../../src/ui/mode.js";

test("only the known modes are accepted", () => {
    assert.equal(parseMode("terminal"), "terminal");
    assert.equal(parseMode("desktop"), "desktop");
    for (const other of [null, undefined, "", "toString"]) assert.equal(parseMode(other), null);
});
