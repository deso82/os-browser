import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRemoved } from "../../src/ui/tools.js";

test("a damaged choice removes nothing", () => {
    assert.deepEqual(parseRemoved('["rust", "php"]'), ["rust", "php"]);
    for (const text of [null, "", "{", "{}", "[1]"]) assert.deepEqual(parseRemoved(text), []);
});
