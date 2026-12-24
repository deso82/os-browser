import { expect as impatient } from "@playwright/test";
import { test } from "./bars.js";

const expect = impatient.configure({ timeout: 60_000 });

test("Escape does not close the first question", async ({ page }) => {
    await page.goto("./");
    const choice = page.locator("#mode");
    await expect(choice).toBeVisible();
    for (let count = 0; count < 4; count++) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(100);
    }
    await expect(choice).toBeVisible();
    await choice.getByRole("button", { name: "Terminal" }).click();
    await expect(choice).toBeHidden();
});

test("the keys go back to Debian when the switch of the mode is cancelled", async ({ page }) => {
    page.on("dialog", question => void question.dismiss());
    await page.goto("./?mode=terminal");
    const button = page.locator("#mode-button");
    await expect(button).toBeEnabled();
    await button.click();
    await expect(page.locator(".xterm-helper-textarea")).toBeFocused();
});

test("reopening Files does not interrupt a running action", async ({ page }) => {
    await page.goto("./?mode=terminal");
    const files = page.locator("#files-button");
    await expect(files).toBeEnabled();
    await files.click();
    const upload = page.locator("#files-upload");
    await expect(page.locator("#files-message")).toBeEmpty();
    await expect(upload).toBeEnabled();
    // Holds the upload until the test lets it go on.
    await page.evaluate(() => {
        const read = File.prototype.arrayBuffer;
        File.prototype.arrayBuffer = async function () {
            await new Promise(resolve => window.addEventListener("go-on", resolve, { once: true }));
            return read.call(this);
        };
    });
    const chooser = page.waitForEvent("filechooser");
    await upload.click();
    await (await chooser).setFiles({ name: "slow.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(page.locator("#files-message")).toHaveText("Uploading…");
    await page.locator("#files-close").click();
    await files.click();
    await page.waitForTimeout(500);
    await expect(upload).toBeDisabled();
    await page.evaluate(() => window.dispatchEvent(new Event("go-on")));
    await expect(page.locator("#files-message")).toHaveText("Uploaded slow.txt");
});
