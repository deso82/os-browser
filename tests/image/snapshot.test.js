// Restores the snapshot twice, as two visitors would.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { path, startNodeGuest } from "../../image/guest.mjs";
import { GUEST } from "../../src/config.js";
import { setupArgs } from "../../src/vm/control.js";

async function restore(t) {
    const { states } = JSON.parse(await readFile(path(GUEST.manifest), "utf8"));
    // A first visit downloads a snapshot; the plan allows 80 MB in all.
    for (const { size } of Object.values(states)) assert.ok(size < 70_000_000, `${size} bytes`);
    const guest = startNodeGuest(states.terminal.path);
    t.after(() => guest.emulator.destroy());
    await guest.started;
    await guest.request("setup", { ...setupArgs({ cols: 90, rows: 33 }), timezone: "Asia/Tokyo" });
    return guest;
}

test("a restored snapshot is current and unique", { timeout: 300_000 }, async t => {
    const identity = "cat /etc/machine-id; head -c 16 /dev/urandom | od -An -tx1";
    const guest = await restore(t);
    assert.equal(await guest.run("stty size"), "33 90");
    assert.equal(await guest.run("date +%Z"), "JST");
    const skew = Number(await guest.run("date +%s")) - Date.now() / 1000;
    assert.ok(Math.abs(skew) < 5, `clock is off by ${skew} s`);
    assert.equal(await guest.run("stat -c %a /"), "755");
    // Or "soft lockup" appears in the terminal after the browser has paused the page.
    assert.equal(await guest.run("cat /proc/sys/kernel/soft_watchdog"), "0");
    assert.equal(await guest.run("systemctl --failed --no-pager --no-legend --plain"), "");

    await guest.request("resize", { cols: 71, rows: 22 });
    assert.equal(await guest.run("stty size"), "22 71");
    await assert.rejects(guest.request("resize", { cols: "x", rows: 1 }), /resize: /);
    await assert.rejects(guest.request("nonsense"), /nonsense: KeyError/);

    const first = await guest.run(identity);
    const second = await (await restore(t)).run(identity);
    assert.equal(first.split("\n").length, 2);
    assert.notEqual(first.split("\n")[0], second.split("\n")[0]);
    assert.notEqual(first.split("\n")[1], second.split("\n")[1]);
});
