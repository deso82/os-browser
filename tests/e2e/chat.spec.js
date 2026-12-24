import { expect as impatient } from "@playwright/test";
import { networkInterfaces } from "node:os";
import { openBars, test } from "./bars.js";

const expect = impatient.configure({ timeout: 60_000 });
const PAGE = "./?mode=terminal&relay=ws://localhost:8081";
const CODE = () => `test-${Math.random().toString(36).slice(2, 12)}`;

/**
 * Browsers hide their local address behind a ".local" name, which not every test machine can
 * resolve. Both browsers run here, so put this machine's address back.
 */
async function reachable(page) {
    const address = Object.values(networkInterfaces()).flat()
        .find(each => each?.family === "IPv4" && !each.internal)?.address ?? "127.0.0.1";
    await page.addInitScript(real => {
        const prototype = window.RTCPeerConnection?.prototype;
        if (!prototype) return;
        const fix = text => text.replace(/[0-9a-f-]+\.local/g, real);
        const describe = prototype.setRemoteDescription;
        prototype.setRemoteDescription = function (value) {
            return describe.call(this, { type: value.type, sdp: fix(value.sdp) });
        };
        const add = prototype.addIceCandidate;
        prototype.addIceCandidate = function (value) {
            return add.call(this, value?.candidate
                ? { candidate: fix(value.candidate), sdpMid: value.sdpMid, sdpMLineIndex: value.sdpMLineIndex }
                : value);
        };
    }, address);
}

async function join(page, name) {
    await page.locator("#chat-name").fill(name);
    await page.locator("#chat").getByRole("button", { name: "Join" }).click();
}

test("two people with the same code exchange messages and files", async ({ browser, page }) => {
    const code = CODE();
    const context = await browser.newContext();
    await openBars(context);
    const other = await context.newPage();
    for (const each of [page, other]) await reachable(each);
    const errors = [];
    for (const each of [page, other]) each.on("pageerror", error => errors.push(error.message));

    await page.goto(PAGE);
    await expect(page.locator("#chat-button")).toBeEnabled();
    await page.locator("#chat-button").click();
    await page.locator("#chat-code").fill(code);
    await join(page, "Ada");

    // The invite link opens the window with the code, and the address forgets it.
    await other.goto(`${new URL(PAGE, page.url())}#room=${code}`);
    await expect(other.locator("#chat-code")).toHaveValue(code);
    expect(other.url()).not.toContain(code);
    // Capitals and spaces in a typed code do not matter.
    await other.locator("#chat-code").fill(` ${code.toUpperCase()} `);
    await join(other, "Bob <b>");

    await expect(page.locator("#chat-people")).toHaveText("Bob <b>");
    await expect(other.locator("#chat-people")).toHaveText("Ada");
    await expect(other.locator("#chat-relays")).toHaveText("Connected to 1 of 1 relays.");

    await page.locator("#chat-text").fill("hello <img src=x>");
    await page.locator("#chat-text").press("Enter");
    await expect(other.locator("#chat-log")).toContainText("Ada: hello <img src=x>");

    const chooser = other.waitForEvent("filechooser");
    await other.locator("#chat-file").click();
    await (await chooser).setFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("from Bob\n") });
    await page.locator("#chat-log").getByRole("button", { name: "Save in Debian" }).click();
    await expect(page.locator("#chat-log")).toContainText("Saved in your home folder as note.txt");

    await page.locator("#chat .chat-close").last().click();
    await page.locator(".xterm-helper-textarea").focus();
    await page.keyboard.type("cat note.txt\n");
    await expect(page.locator(".xterm-rows")).toContainText("from Bob");

    await other.locator("#chat-leave").click();
    await page.locator("#chat-button").click();
    await expect(page.locator("#chat-people")).toHaveText("nobody else yet");
    expect(errors).toEqual([]);
    await context.close();
});
