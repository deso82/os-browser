import assert from "node:assert/strict";
import { test } from "node:test";
import { desktopClipboard, visibleText } from "../../src/ui/clipboard.js";

test("the visible screen is copied with wrapped lines joined", () => {
    const lines = [["scrolled out"], ["$ long comm"], ["and here   ", true], ["output  "], [""], [""]]
        .map(([text, isWrapped = false]) => ({ isWrapped, translateToString: trim => trim ? text.trimEnd() : text }));
    const active = { viewportY: 1, getLine: row => lines[row] };
    assert.equal(visibleText({ buffer: { active }, rows: 5 }), "$ long command here\noutput");
});

test("Ctrl+C in the guest only copies something new", async t => {
    globalThis.window = { addEventListener() {} };
    t.after(() => delete globalThis.window);
    let content = "first";
    const codes = [];
    const clipboard = desktopClipboard({
        async request(command, args) {
            if (command === "get_clipboard") return content && "path";
            if (command === "set_clipboard") content = args.path;
        },
        readFile: async () => new TextEncoder().encode(content),
        writeFile: async data => new TextDecoder().decode(data),
        sendCodes: code => codes.push(...code),
        pressKey: code => codes.push(...code),
    });
    assert.equal(await clipboard.copied(), "first");
    assert.equal(await clipboard.copied(), "");
    await clipboard.paste("from outside");
    assert.equal(await clipboard.copied(), "");
    assert.deepEqual(codes, [0x9d, 0x2a, 0xe0, 0x52, 0xaa]);
    content = "second";
    assert.equal(await clipboard.copied(), "second");
    assert.equal(await clipboard.copy(), "second");
});
