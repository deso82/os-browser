// Moves a home folder from one machine to another, as a reload does.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { path, startNodeGuest } from "../../image/guest.mjs";
import { GUEST } from "../../src/config.js";
import { exportHome } from "../../src/storage/autosave.js";
import { setupArgs } from "../../src/vm/control.js";

async function restore(t) {
    const { states } = JSON.parse(await readFile(path(GUEST.manifest), "utf8"));
    const guest = startNodeGuest(states.terminal.path);
    t.after(() => guest.emulator.destroy());
    await guest.started;
    await guest.request("setup", setupArgs({ cols: 90, rows: 33 }));
    return {
        ...guest,
        readFile: async name => (await guest.emulator.read_file(name)).slice(),
        async writeFile(data) {
            const name = `/var/lib/os-browser/import-${randomUUID()}`;
            await guest.emulator.create_file(name, data);
            return name;
        },
    };
}

const bytes = text => new TextEncoder().encode(text);

test("the home folder moves to another machine", { timeout: 300_000 }, async t => {
    const [first, second] = await Promise.all([restore(t), restore(t)]);

    const shipped = await first.request("home_token");
    assert.deepEqual(await exportHome(first, shipped), { token: shipped });

    await first.run("mkdir -p a/b .cache; echo hello >a/b/c; ln -s a/b/c link; chmod 600 a/b/c; echo x >.cache/x");
    await first.run("echo 'greeting=fromrc' >>.bashrc; sudo touch rootfile; echo old >same; echo new >same");
    const { token, data } = await exportHome(first, shipped);
    assert.notEqual(token, shipped);
    // Nothing is left behind.
    assert.equal(await first.run("sudo ls /var/lib/os-browser | grep -v discard"), "");
    // Settled after two seconds, then stable.
    // Not "sleep" in the guest: the shell writes its history after that, which is a change.
    await new Promise(resolve => setTimeout(resolve, 3_500));
    const settled = await first.request("home_token");
    assert.equal(await first.request("home_token"), settled);

    await assert.rejects(second.writeFile(bytes("junk")).then(name => second.request("import_home", { path: name })), /import_home/);
    assert.equal(await second.run("ls -A | grep -c bashrc"), "1");
    await second.run("touch stale");
    await second.request("import_home", { path: await second.writeFile(data) });
    await second.run("true"); // The shell starts again at this prompt.
    assert.equal(await second.run("cat link; stat -c '%a %U' a/b/c; stat -c %U rootfile; echo $greeting; pwd"),
        "hello\n600 user\nroot\nfromrc\n/home/user");
    assert.equal(await second.run("ls -Ad .cache stale 2>/dev/null"), "");
    assert.equal(await second.run("stat -c '%a %U' ."), await first.run("stat -c '%a %U' ."));
    assert.match(await second.run("history"), /echo hello/);
});

test("files go in and out of the home folder", { timeout: 300_000 }, async t => {
    const guest = await restore(t);
    const send = async (name, folder, text) =>
        guest.request("receive", { path: await guest.writeFile(bytes(text)), folder, name });

    await guest.run("mkdir -p docs/deep; ln -s /etc outside; ln -s nowhere broken");
    assert.equal(await send("note.txt", "docs", "one"), "note.txt");
    assert.equal(await send("note.txt", "docs", "two"), "note (2).txt");
    assert.equal(await send("../../etc/evil", "docs", ""), "evil");
    assert.equal(await guest.run("cat docs/note*; stat -c '%a %U' docs/note.txt"), "twoone644 user");
    assert.deepEqual(await guest.request("list_folder", { path: "docs" }), [
        { name: "deep", folder: true, size: (await guest.request("list_folder", { path: "docs" }))[0].size },
        { name: "evil", folder: false, size: 0 },
        { name: "note (2).txt", folder: false, size: 3 },
        { name: "note.txt", folder: false, size: 3 },
    ]);

    await guest.run("printf 'late \\303\\251' >docs/note.txt");
    const file = await guest.readFile(await guest.request("prepare_download", { path: "docs/note.txt" }));
    assert.equal(new TextDecoder().decode(file), "late é");
    const empty = await guest.readFile(await guest.request("prepare_download", { path: "docs/evil" }));
    assert.equal(empty.length, 0);

    await assert.rejects(guest.request("prepare_download", { path: "outside/passwd" }), /outside the home folder/);
    await assert.rejects(guest.request("list_folder", { path: "../.." }), /outside the home folder/);
    await assert.rejects(guest.request("prepare_download", { path: "docs" }), /not a file/);
});
