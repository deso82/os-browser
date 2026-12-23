// Cold-boots the built Debian image.
import assert from "node:assert/strict";
import { test } from "node:test";
import { startNodeGuest } from "../../image/guest.mjs";
import { PROMPT } from "../../src/config.js";

test("Debian boots to a working system", { timeout: 600_000 }, async t => {
    const guest = startNodeGuest();
    t.after(() => guest.emulator.destroy());
    const start = Date.now();
    await guest.waitFor(PROMPT);
    t.diagnostic(`cold boot: ${Math.round((Date.now() - start) / 1000)} s`);

    assert.match(await guest.run("cat /etc/os-release"), /VERSION_ID="12"/);
    assert.equal(await guest.run("sudo id -u"), "0");
    assert.match(await guest.run("apt --version"), /^apt \d.*\(i386\)/);
    assert.match(await guest.run("dpkg --audit; echo audited"), /^audited$/);
    assert.match(await guest.run("python3 -c 'print(6*7)'"), /^42$/);
    assert.equal(await guest.run("systemctl --failed --no-pager --no-legend --plain"), "");
    // The image is public: a key in it would be shared by everyone.
    assert.equal(await guest.run("ls /etc/ssh/ssh_host_* 2>/dev/null | wc -l"), "0");
    await guest.request("ping", {}, 60_000);
});
