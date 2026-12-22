// Cold-boots the built Debian image in Node and drives it over the serial port.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { GUEST, PROMPT, kernelCmdline } from "../../src/config.js";
import { V86 } from "../../vendor/v86/libv86.mjs";

const path = name => fileURLToPath(new URL(`../../${name}`, import.meta.url));

test("Debian boots to a working system", { timeout: 600_000 }, async t => {
    const emulator = new V86({
        wasm_path: path(GUEST.wasm),
        bios: { url: path(GUEST.bios) },
        filesystem: { basefs: path(GUEST.fsIndex), baseurl: path(GUEST.fsFiles) },
        bzimage_initrd_from_filesystem: true,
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
    /** Resolves when the text has been printed. */
    const waitFor = text => new Promise(resolve => {
        changed = () => output.includes(text) && resolve(undefined);
        changed();
    });
    let count = 0;
    /** Runs a command and returns what it printed. */
    const run = async command => {
        const id = ++count;
        output = "";
        // The quotes keep the markers out of the echoed command line.
        emulator.serial0_send(`echo "BEG""IN${id}"; ${command}; echo "EN""D${id}=$?"\n`);
        await waitFor(`END${id}=`);
        return output.split(`BEGIN${id}\r\n`)[1].split(`END${id}=`)[0].replaceAll("\r", "").trim();
    };

    const start = Date.now();
    await waitFor(PROMPT);
    t.diagnostic(`cold boot: ${Math.round((Date.now() - start) / 1000)} s`);

    assert.match(await run("cat /etc/os-release"), /VERSION_ID="12"/);
    assert.equal(await run("stty size"), "30 100");
    assert.equal(await run("sudo id -u"), "0");
    assert.match(await run("apt --version"), /^apt \d.*\(i386\)/);
    assert.match(await run("dpkg --audit; echo audited"), /^audited$/);
    assert.match(await run("python3 -c 'print(6*7)'"), /^42$/);
    assert.equal(await run("systemctl --failed --no-pager --no-legend --plain"), "");
    t.diagnostic(await run("free -m"));
});
