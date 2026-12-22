// Boots the committed guest in Node and drives it over the serial port.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { GUEST, kernelCmdline } from "../../src/config.js";
import { V86 } from "../../vendor/v86/libv86.mjs";

const root = new URL("../../", import.meta.url);
const load = async path => ({ buffer: new Uint8Array(await readFile(new URL(path, root))).buffer });

test("guest boots to a working shell", { timeout: 120_000 }, async t => {
    const emulator = new V86({
        wasm_path: new URL(GUEST.wasm, root).pathname,
        bios: await load(GUEST.bios),
        bzimage: await load(GUEST.kernel),
        cmdline: kernelCmdline(100, 30),
        memory_size: GUEST.memoryMB * 1024 * 1024,
        autostart: true,
    });
    t.after(() => emulator.destroy());

    let output = "";
    let changed = () => {};
    emulator.add_listener("serial0-output-byte", byte => {
        output += String.fromCharCode(byte);
        changed();
    });
    /** Resolves when the output matches. */
    const waitFor = pattern => new Promise(resolve => {
        changed = () => pattern.test(output) && resolve(undefined);
        changed();
    });

    await waitFor(/root@os-browser:~# /);
    emulator.serial0_send("echo \"$(uname -m) $(stty size) $((6*7))\"\n");
    await waitFor(/i686 30 100 42/);
    emulator.serial0_send("exit\n");
    output = "";
    await waitFor(/root@os-browser:~# /);
    assert.ok(output.includes("M0 test guest"), "shell is respawned after exit");
});
