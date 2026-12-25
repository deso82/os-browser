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

/** The desktop, with ways to see which windows are not hidden. @param {import("node:test").TestContext} t */
async function openDesktop(t) {
    const { states } = JSON.parse(await readFile(path(GUEST.manifest), "utf8"));
    const guest = startNodeGuest(states.desktop.path);
    t.after(() => guest.emulator.destroy());
    await guest.started;
    await guest.request("setup", setupArgs({ cols: 200, rows: 33 }));
    await guest.request("resize_desktop", { width: 480, height: 806 });
    // As programs started by IceWM.
    await guest.run("export $(sudo cat /proc/$(pgrep -x icewm)/environ | tr '\\0' '\\n' | grep -E '^(DISPLAY|DBUS_SESSION_BUS_ADDRESS)=')");
    /** How many windows of each are not hidden. */
    const shown = () => guest.run("echo $(for name in mousepad pcmanfm xterm geany; do icesh -c $name prop WM_STATE 2>/dev/null | grep -c Normal; done)");
    const until = async (/** @type {string} */ wanted) => {
        for (let count = 0; count < 60 && await shown() !== wanted; count++) await guest.run("sleep 1");
        assert.equal(await shown(), wanted);
    };
    return { ...guest, shown, until };
}

test("programs have a window ready, which any way to start them shows", { timeout: 300_000 }, async t => {
    const guest = await openDesktop(t);
    const { shown, until } = guest;
    assert.equal(await shown(), "0 0 0 0");
    await guest.run("osb-open pcmanfm");
    await until("0 1 0 0");
    // A small screen is filled, so that the window's buttons can be reached.
    assert.match(await guest.run("icesh -c pcmanfm clients"), / 4[78]\dx/);

    // Started otherwise, a program that runs once must not open a file in its hidden window.
    await guest.run("echo text >note.txt; (mousepad note.txt >/dev/null 2>&1 &)");
    await until("1 1 0 0");

    // The shell of the terminal starts late, so it has the settings of the user's home folder.
    await guest.run("echo 'touch started' >>.bashrc");
    await guest.run("osb-open xterm");
    await until("1 1 1 0");
    await guest.run("until [ -e started ]; do sleep 1; done");

    // The next window is a new one.
    await guest.run("(osb-open xterm >/dev/null 2>&1 &)");
    await until("1 1 2 0");
});

test("Geany opens files, and keeps the settings of the user's home folder", { timeout: 300_000 }, async t => {
    const [fresh, returning] = await Promise.all([openDesktop(t), openDesktop(t)]);

    await fresh.run("echo text >note.txt; (geany note.txt >/dev/null 2>&1 &)");
    await fresh.until("0 0 0 1");
    await fresh.run("until icesh -c geany clients | grep note.txt; do sleep 1; done");

    // A home folder that was saved with other settings.
    await returning.run("mkdir -p saved/.config/geany; cd saved; echo x >a.c; "
        + "printf '[geany]\\npref_editor_tab_width=3\\n[files]\\nrecent_files=/home/user/a.c;\\n' >.config/geany/geany.conf; "
        + "tar -cf - . | zstd -q | sudo tee /var/lib/os-browser/import-test >/dev/null; cd");
    await returning.request("import_home", { path: "/var/lib/os-browser/import-test" }, 60_000);
    // The new window does not appear by itself. A click while it is on its way waits for it.
    await returning.run("until icesh clients | grep '(geany'; do sleep 1; done; ls /tmp/osb-ready/geany.starting");
    assert.equal(await returning.shown(), "0 0 0 0");
    await returning.run("(osb-open geany >/dev/null 2>&1 &)");
    await returning.until("0 0 0 1");
    assert.equal(await returning.run("pgrep -c -x geany"), "1");
    // It was that window, and not one started after waiting in vain.
    assert.equal(await returning.run("ls /tmp/osb-ready | grep geany"), "");
    assert.match(await returning.run("icesh -c geany clients"), / 4[78]\dx/);
    await returning.run("icesh -c geany close; while pgrep -x geany; do sleep 1; done");
    const settings = await returning.run("grep -E '^(pref_editor_tab_width|recent_files)=' .config/geany/geany.conf");
    assert.equal(settings, "pref_editor_tab_width=3\nrecent_files=/home/user/a.c;");
});
