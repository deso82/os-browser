import assert from "node:assert/strict";
import { test } from "node:test";
import { formatSize } from "../../src/ui/files.js";

test("sizes are short", () => {
    const sizes = [0, 999, 1000, 9_949, 9_960, 999_499, 999_600, 12_300_000, 5e12];
    assert.deepEqual(sizes.map(formatSize),
        ["0 B", "999 B", "1.0 kB", "9.9 kB", "10 kB", "999 kB", "1.0 MB", "12 MB", "5000 GB"]);
});
