import { expect as impatient } from "@playwright/test";
import { test } from "./bars.js";

const expect = impatient.configure({ timeout: 60_000 });
const PROMPT = "user@os-browser:~$";

/**
 * Stands in for the public name server: every name has the same test address. Done inside the
 * page, because Playwright's request interception stops the page from loading in WebKit.
 */
function answerNameLookups() {
    const real = window.fetch;
    window.fetch = async (input, init) => {
        if (input !== "https://cloudflare-dns.com/dns-query") return real(input, init);
        const query = /** @type {Uint8Array} */ (init?.body);
        let end = 12;
        while (query[end]) end += query[end] + 1;
        end += 5; // the last label, the type and the class
        const address = query[end - 3] === 1; // an IPv4 address is asked for
        const record = address ? [0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 192, 0, 2, 1] : [];
        const reply = new Uint8Array([...query.subarray(0, end), ...record]);
        reply.set([0x81, 0x80], 2);
        reply.set([0, address ? 1 : 0, 0, 0, 0, 0], 6);
        return new Response(reply);
    };
}

test("reaches a server through the relay the user enters", async ({ page }) => {
    await page.addInitScript(answerNameLookups);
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
