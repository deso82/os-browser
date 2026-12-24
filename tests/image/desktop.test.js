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
    await guest.request("resize_desktop", { width: 480, height: 806 }, 60_000);
    assert.equal(await guest.run(size), "1");
    await guest.request("resize_desktop", { width: 1024, height: 768 }, 60_000);
    await guest.request("resize_desktop", { width: 480, height: 806 }, 60_000);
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

test("programs are open in the snapshot, hidden, and follow a restored home folder", { timeout: 300_000 }, async t => {
    const { states } = JSON.parse(await readFile(path(GUEST.manifest), "utf8"));
    const guest = startNodeGuest(states.desktop.path);
    t.after(() => guest.emulator.destroy());
    await guest.started;
    await guest.request("setup", setupArgs({ cols: 90, rows: 33 }));
    await guest.run("export DISPLAY=:0 $(tr '\\0' '\\n' </proc/$(pgrep -x icewm)/environ | grep ^DBUS_SESSION_BUS_ADDRESS)");
    const shown = () => guest.run("icesh -a -v list 2>/dev/null | grep -o '([a-z]*\\.' | tr -d '(.' | sort | tr '\\n' ' '");
    const ready = () => guest.run("ls -m /tmp/os-browser-ready");
    const until = async (get, wanted) => {
        const end = Date.now() + 90_000;
        let value;
        while ((value = await get()) !== wanted && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 500));
        assert.equal(value, wanted);
    };
    assert.equal(await shown(), "");
    assert.equal(await ready(), "mousepad, pcmanfm, xterm");

    // They fit on the screen of a phone.
    await guest.request("resize_desktop", { width: 480, height: 806 }, 60_000);
    const outside = async () => {
        const list = await guest.run("for id in $(sed 's/$/ /' /tmp/os-browser-ready/*); do icesh -w $id list; done");
        return list.split("\n").filter(line => {
            const [width, height, left, top] = line.match(/-?\d+/g).slice(-4).map(Number);
            return left + width > 480 || top + height > 806;
        }).join("\n");
    };
    await until(outside, "");

    // A home folder with other settings of the file manager.
    const old = await guest.run("pgrep -x xterm; pgrep -x pcmanfm");
    const settings = "~/.config/pcmanfm/default/pcmanfm.conf";
    await guest.run(`mkdir -p ~/.config/pcmanfm/default; echo '[ui]' > ${settings}; echo 'win_width=555' >> ${settings}`);
    const { path: archive } = await guest.request("export_home");
    await guest.request("import_home", { path: archive });
    await until(ready, "mousepad, xterm");
    const now = await guest.run("pgrep -x xterm; pgrep -x pcmanfm");
    assert.equal(now.split("\n").length, 2);
    for (const pid of now.split("\n")) assert.ok(!old.split("\n").includes(pid), "still runs with the old settings");
    assert.match(await guest.run(`cat ${settings}`), /win_width=555/);
    assert.equal(await shown(), "");

    // Each is shown once, without starting anything; then the program starts.
    await guest.run("osb-open xterm");
    await until(shown, "xterm");
    assert.equal(await guest.run("pgrep -c -x xterm"), "1");
    await guest.run("osb-open mousepad");
    await until(shown, "mousepad xterm");
    await guest.run("osb-open mousepad");
    await until(shown, "mousepad mousepad xterm");
    assert.equal(await guest.run("pgrep -c -x mousepad"), "1");
    assert.equal(await ready(), "");
});
