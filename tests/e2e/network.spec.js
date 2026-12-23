import { expect as impatient, test } from "@playwright/test";

const expect = impatient.configure({ timeout: 60_000 });
const PROMPT = "user@os-browser:~$";

/** Answers a DNS query: every name has the same test address. @param {Buffer} query */
function answer(query) {
    let end = 12;
    while (query[end]) end += query[end] + 1;
    end += 5; // the last label, the type and the class
    const address = query.readUInt16BE(end - 4) === 1; // an IPv4 address is asked for
    const reply = Buffer.from(query.subarray(0, end));
    reply.writeUInt16BE(0x8180, 2);
    reply.writeUInt16BE(address ? 1 : 0, 6);
    reply.writeUInt32BE(0, 8);
    const record = Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 192, 0, 2, 1]);
    return address ? Buffer.concat([reply, record]) : reply;
}

test("reaches a server through the relay the user enters", async ({ page }) => {
    // Stands in for the public name server.
    await page.route("https://cloudflare-dns.com/dns-query", route => route.fulfill({
        contentType: "application/dns-message",
        headers: { "access-control-allow-origin": "*" },
        body: answer(route.request().postDataBuffer() ?? Buffer.alloc(0)),
    }));
    page.on("dialog", dialog => void dialog.accept());
    await page.goto("./?mode=terminal");
    const screen = page.locator(".xterm-rows");
    await expect(screen).toContainText(PROMPT);

    await page.getByRole("button", { name: "Network" }).click();
    await page.locator("#network-relay").fill("https://example.org");
    await page.getByRole("button", { name: "Connect" }).click();
    await expect(page.locator("#network-message")).toContainText("wss://");

    await page.locator("#network-relay").fill("ws://localhost:8081/wisp/");
    const reloaded = page.waitForEvent("load");
    await page.getByRole("button", { name: "Connect" }).click();
    await reloaded;

    await expect(page.getByRole("button", { name: "Network" })).toHaveText("Net ✓");
    await expect(screen).toContainText(PROMPT);
    await page.locator(".xterm-screen").click();
    // The test relay sends every connection to itself, so any name will do.
    await page.keyboard.type('until r=$(curl -sf -m 5 http://relay.test/); do sleep 1; done; echo "got=$r"\n');
    await expect(screen).toContainText("got=relay");
});
