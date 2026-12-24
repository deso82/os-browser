import assert from "node:assert/strict";
import { test } from "node:test";
import { clean, cleanFileName, cleanName, localRelay, newRoomCode, normalCode, roomFromHash } from "../../src/chat/room.js";

test("room codes are long, random and accepted from a link", () => {
    const code = newRoomCode();
    assert.match(code, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    assert.notEqual(code, newRoomCode());
    assert.equal(roomFromHash(`#room=${code}`), code);
    assert.equal(roomFromHash(`#room=${encodeURIComponent("my+café&room!")}`), "my+café&room!");
    assert.equal(normalCode(" ABCD-efgh 2345 "), "abcd-efgh2345");
    for (const hash of ["", "#room=short", "#room=<script>alert(1)</script>"]) assert.equal(roomFromHash(hash), "");
});

test("text from others cannot disguise itself", () => {
    assert.equal(clean("a\u202Eb\u0000c\nd ", 10), "abc\nd");
    assert.equal(clean(42, 10), "");
    assert.equal(cleanName("  Ada\n\tL  "), "Ada L");
    assert.equal(cleanName({}), "?");
    assert.equal(cleanFileName("../../.bashrc"), "_.._.bashrc");
    assert.equal(cleanFileName(undefined), "file");
});

test("only a relay on this computer can be set from the address", () => {
    assert.equal(localRelay("?relay=ws://localhost:8081"), "ws://localhost:8081");
    for (const url of ["wss://example.com", "ws://localhost.example.com:1", "ws://localhost:1/x"]) {
        assert.equal(localRelay(`?relay=${url}`), "");
    }
});
