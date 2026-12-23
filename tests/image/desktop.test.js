// Checks the snapshot with the running desktop.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { path, startNodeGuest } from "../../image/guest.mjs";
import { GUEST } from "../../src/config.js";
import { setupArgs } from "../../src/vm/control.js";

test("the desktop runs in its snapshot and changes its size", { timeout: 300_000 }, async t => {
    const { states } = JSON.parse(await readFile(path(GUEST.manifest), "utf8"));
    const guest = startNodeGuest(states.desktop.path);
    t.after(() => guest.emulator.destroy());
    await guest.started;
    await guest.request("setup", setupArgs({ cols: 90, rows: 33 }));
    await guest.request("start_desktop"); // Already running.
    assert.equal(await guest.run("pgrep -c -x icewm"), "1");
    assert.equal(await guest.run("systemctl --failed --no-pager --no-legend --plain"), "");

    const size = "DISPLAY=:0 xrandr | grep -c 'current 480 x 806'";
    assert.equal(await guest.run(size), "0");
    await guest.request("resize_desktop", { width: 480, height: 806 });
    assert.equal(await guest.run(size), "1");
    await guest.request("resize_desktop", { width: 1024, height: 768 });
    await guest.request("resize_desktop", { width: 480, height: 806 });
    assert.equal(await guest.run(size), "1");

    await guest.request("keyboard_layout", { layout: "it" });
    assert.match(await guest.run("DISPLAY=:0 setxkbmap -query"), /layout:\s+it/);
    await assert.rejects(guest.request("keyboard_layout", { layout: "nonsense" }), /keyboard_layout/);

    // Text goes in and out of the clipboard.
    const text = "één\nline ".repeat(3000);
    const name = `/var/lib/os-browser/import-${randomUUID()}`;
    await guest.emulator.create_file(name, new TextEncoder().encode(text));
    await guest.request("set_clipboard", { path: name });
    for (const selections of [["primary"], ["clipboard", "primary"]]) {
        const copy = await guest.request("get_clipboard", { selections });
        assert.equal(new TextDecoder().decode((await guest.emulator.read_file(copy)).slice()), text);
        await guest.request("discard", { path: copy });
    }
    assert.equal(await guest.run("sudo ls /var/lib/os-browser"), "");
});
