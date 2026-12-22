import assert from "node:assert/strict";
import { test } from "node:test";
import { cursorKey, withCtrl } from "../../src/ui/keys.js";

test("Ctrl maps letters to control characters and leaves the rest alone", () => {
    assert.equal(withCtrl("c"), "\x03");
    assert.equal(withCtrl("C"), "\x03");
    assert.equal(withCtrl("["), "\x1b");
    assert.equal(withCtrl(" "), "\0");
    for (const text of ["1", "é", "pasted text", "\r"]) assert.equal(withCtrl(text), text);
});

test("cursor keys follow the terminal mode", () => {
    assert.equal(cursorKey("A", false), "\x1b[A");
    assert.equal(cursorKey("A", true), "\x1bOA");
});
