import assert from "node:assert/strict";
import { test } from "node:test";
import { createControl, setupArgs } from "../../src/vm/control.js";

/** A serial port whose other end is the given function. */
function fakePort(answer) {
    let listener;
    return {
        add_listener: (event, callback) => listener = callback,
        serial_send_bytes(port, data) {
            assert.equal(port, 1);
            const text = answer(JSON.parse(new TextDecoder().decode(data)));
            for (const byte of new TextEncoder().encode(text)) listener(byte);
        },
    };
}

test("a request resolves with the matching reply, ignoring noise", async () => {
    let seen;
    const request = createControl(fakePort(message => {
        seen = message;
        return `kernel: hello\n{"id":99}\n{"id":${message.id}}\n`;
    }));
    await request("resize", { cols: 80, rows: 24 });
    assert.deepEqual(seen, { id: 1, command: "resize", args: { cols: 80, rows: 24 } });
});

test("a request rejects on an error or silence", async () => {
    const failing = createControl(fakePort(({ id }) => `{"id":${id},"error":"no"}\n`));
    await assert.rejects(failing("ping"), /ping: no/);
    const silent = createControl(fakePort(() => ""));
    await assert.rejects(silent("ping", {}, 10), /no answer/);
});

test("every start gets its own seed", () => {
    const size = { cols: 80, rows: 24 };
    const [a, b] = [setupArgs(size), setupArgs(size)];
    assert.match(a.seed, /^[0-9a-f]{128}$/);
    assert.notEqual(a.seed, b.seed);
});
