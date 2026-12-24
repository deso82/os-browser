import assert from "node:assert/strict";
import { test } from "node:test";
import { createAutosave } from "../../src/storage/autosave.js";

/** A guest whose home folder is one string. */
function fakeGuest(content) {
    const guest = {
        content,
        discarded: 0,
        async request(command, args) {
            if (command === "discard") guest.discarded++;
            if (command !== "export_home") return null;
            return args.unless === guest.content ? { token: guest.content } : { token: guest.content, path: guest.content };
        },
        readFile: async path => new TextEncoder().encode(path),
    };
    return guest;
}

test("only changes are stored", async t => {
    const guest = fakeGuest("a");
    const stored = [];
    const autosave = createAutosave({
        guest, token: "a", pauseMs: 1e6,
        store: async data => void stored.push(new TextDecoder().decode(data)),
        onResult: error => assert.equal(error, undefined),
    });
    t.after(() => autosave.stop());
    await autosave.save();
    guest.content = "b";
    await Promise.all([autosave.save(), autosave.save()]);
    await autosave.save();
    assert.deepEqual(stored, ["b"]);
    assert.equal(guest.discarded, 1);
});

test("a failed save is reported and tried again", async t => {
    const guest = fakeGuest("b");
    const results = [];
    let full = true;
    const autosave = createAutosave({
        guest, token: "a", pauseMs: 1e6,
        async store() {
            if (full) throw new Error("full");
        },
        onResult: error => results.push(error?.message),
    });
    t.after(() => autosave.stop());
    await autosave.save();
    full = false;
    await autosave.save();
    await autosave.save();
    assert.deepEqual(results, ["full", undefined]);
});

test("changes are saved without a call, until stopped", async () => {
    const guest = fakeGuest("b");
    let count = 0;
    let saved = () => {};
    const first = new Promise(resolve => saved = resolve);
    const autosave = createAutosave({
        guest, token: "a", pauseMs: 1, store: async () => void count++, onResult: () => saved(),
    });
    await first;
    await autosave.stop();
    guest.content = "c";
    await autosave.save();
    assert.equal(count, 1);
});

test("a change during a save is saved too", async t => {
    const guest = fakeGuest("b");
    const stored = [];
    const autosave = createAutosave({
        guest, token: "a", pauseMs: 1e6,
        store: async data => void stored.push(new TextDecoder().decode(data)),
        onResult: error => assert.equal(error, undefined),
    });
    t.after(() => autosave.stop());
    autosave.save();
    guest.content = "c";
    await autosave.save();
    assert.deepEqual(stored, ["b", "c"]);
});

test("the end of a failure is reported even if nothing has changed", async t => {
    const guest = fakeGuest("a");
    const { request } = guest;
    guest.request = async () => { throw new Error("silence"); };
    const results = [];
    const autosave = createAutosave({
        guest, token: "a", pauseMs: 1e6, store: async () => {}, onResult: error => results.push(error?.message),
    });
    t.after(() => autosave.stop());
    await autosave.save();
    guest.request = request;
    await autosave.save();
    await autosave.save();
    assert.deepEqual(results, ["silence", undefined]);
});
