// The prepared windows of the other editions. Skips an edition that is not built.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { path, startNodeGuest } from "../../image/guest.mjs";
import { setupArgs } from "../../src/vm/control.js";

/** @param {string} edition */
const manifest = edition => path(`debian/manifest-${edition}.json`);
/** @param {string} edition */
const options = edition => ({ timeout: 300_000, skip: !existsSync(manifest(edition)) && "not built" });

/** @param {import("node:test").TestContext} t @param {string} edition */
async function openDesktop(t, edition) {
    const { states } = JSON.parse(await readFile(manifest(edition), "utf8"));
    const guest = startNodeGuest(states.desktop.path, edition);
    t.after(() => guest.emulator.destroy());
    await guest.started;
    await guest.request("setup", setupArgs({ cols: 200, rows: 33 }));
    await guest.request("resize_desktop", { width: 480, height: 806 });
    await guest.run("export $(sudo cat /proc/$(pgrep -x icewm)/environ | tr '\\0' '\\n' | grep -E '^(DISPLAY|DBUS_SESSION_BUS_ADDRESS)=')");
    /** The state of a program's window. @param {string} name */
    const state = name => guest.run(`for w in $(icesh clients | grep -i '(${name}\\.' | cut -d' ' -f1); do icesh -w $w prop WM_STATE; done | grep -oE 'Normal|Iconic|Withdrawn'`);
    return { ...guest, state };
}

test("Kids: Tux Paint is ready, and keeps the drawings of the home folder", options("kids"), async t => {
    const guest = await openDesktop(t, "kids");
    assert.notEqual(await guest.state("tuxpaint"), "Normal");
    assert.notEqual(await guest.state("pcmanfm"), "Normal");
    await guest.run("mkdir -p saved/.tuxpaint/saved; cd saved; echo drawing >.tuxpaint/saved/20260101000000.png; "
        + "echo 20260101000000 >.tuxpaint/current_id.txt; "
        + "tar -cf - . | zstd -q | sudo tee /var/lib/os-browser/import-test >/dev/null; cd; rm -r saved");
    await guest.request("import_home", { path: "/var/lib/os-browser/import-test" }, 60_000);

    const used = () => guest.run("ps -o cputimes= -p $(pgrep -o -x tuxpaint)").then(Number);
    const before = await used();
    await guest.run("osb-open tuxpaint; sleep 8");
    assert.equal(await guest.state("tuxpaint"), "Normal");
    // It had loaded completely, which takes 20 seconds of processor time.
    assert.ok(await used() - before < 6);
    await guest.run("osb-open pcmanfm; sleep 1");
    assert.equal(await guest.state("pcmanfm"), "Normal");
    assert.equal(await guest.run("cat .tuxpaint/saved/20260101000000.png"), "drawing");
});

test("Developer: programs are ready, and Geany can be removed", options("dev"), async t => {
    const [guest, without] = await Promise.all([openDesktop(t, "dev"), openDesktop(t, "dev")]);
    for (const name of ["geany", "pcmanfm", "xterm", "mousepad"]) {
        assert.notEqual(await guest.state(name), "Normal");
        await guest.run(`osb-open ${name}; sleep 1`);
        assert.equal(await guest.state(name), "Normal", name);
    }

    await without.request("remove_tools", { ids: ["geany"] }, 60_000);
    assert.equal(await without.run("pgrep -x geany; command -v geany; grep geany /etc/X11/icewm/menu /etc/X11/icewm/toolbar; ls /tmp/osb-ready | grep geany"), "");
});
