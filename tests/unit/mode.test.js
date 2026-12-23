import assert from "node:assert/strict";
import { test } from "node:test";
import { parseChoice } from "../../src/ui/mode.js";

test("a choice from the address or an earlier visit", () => {
    assert.deepEqual(parseChoice("dev", "terminal"), { edition: "dev", mode: "terminal" });
    assert.deepEqual(parseChoice(null, "desktop"), { edition: "standard", mode: "desktop" });
    assert.deepEqual(parseChoice("dev", null), { edition: "dev", mode: null });
    assert.deepEqual(parseChoice("toString", "x"), { edition: "standard", mode: null });
});

test("the kids edition always starts the desktop", () => {
    for (const mode of [null, "terminal", "desktop"]) {
        assert.deepEqual(parseChoice("kids", mode), { edition: "kids", mode: "desktop" });
    }
});
