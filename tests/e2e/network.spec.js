import { expect as impatient, test } from "@playwright/test";

const expect = impatient.configure({ timeout: 60_000 });
const PROMPT = "user@os-browser:~$";

test("reaches a server through the relay the user enters", async ({ page }) => {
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
    // The test relay sends every connection to itself, so any address will do.
    await page.keyboard.type('until r=$(curl -sf -m 5 http://192.0.2.1/); do sleep 1; done; echo "got=$r"\n');
    await expect(screen).toContainText("got=relay");
});
