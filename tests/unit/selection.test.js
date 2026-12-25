import assert from "node:assert/strict";
import { test } from "node:test";
import { wordAt } from "../../src/ui/selection.js";

test("a long press selects a word, also one that goes on over wrapped lines", () => {
    // 8 columns
    const lines = [["see http"], ["s://a.bc", true], ["/d now", true], ["next"]].map(([text, isWrapped = false]) => ({
        isWrapped,
        getCell: column => column < 8 ? { getChars: () => text[column] ?? "", getWidth: () => 1 } : undefined,
    }));
    const buffer = { getLine: row => lines[row] };
    assert.deepEqual(wordAt(buffer, 8, 0), { start: 0, end: 3 });
    for (const position of [4, 10, 17]) assert.deepEqual(wordAt(buffer, 8, position), { start: 4, end: 18 });
    // Nothing there: only this cell. The last line does not continue the one above.
    assert.deepEqual(wordAt(buffer, 8, 3), { start: 3, end: 4 });
    assert.deepEqual(wordAt(buffer, 8, 25), { start: 24, end: 28 });
});
