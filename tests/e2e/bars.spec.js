import { expect, test } from "@playwright/test";
import { press } from "./bars.js";

test("the bars are out of the way until their arrow is used", async ({ page, isMobile }) => {
    await page.goto("./?mode=terminal");
    await expect(page.locator(".xterm-rows")).toContainText("user@os-browser:~$", { timeout: 60_000 });
    const bar = page.locator("#bar");
    const keys = page.locator("#keys");
    const show = page.getByRole("button", { name: "Show the top bar" });
    await expect(bar).toBeHidden();
    await expect(keys).toBeHidden();
    // Only touch screens have keys at the bottom.
    await expect(page.locator("#keys-handle")).toBeVisible({ visible: !!isMobile });

    await press(show, isMobile);
    await expect(bar).toBeVisible();
    if (isMobile) {
        await press(page.getByRole("button", { name: "Show the bottom bar" }), isMobile);
        await expect(keys).toBeVisible();
    }
    await page.reload();
    await expect(bar).toBeVisible();
    // The keys are there once Debian runs, which takes a while on a slow machine.
    await expect(keys).toBeVisible({ visible: !!isMobile, timeout: 60_000 });

    await press(page.getByRole("button", { name: "Hide the top bar" }), isMobile);
    await expect(bar).toBeHidden();
});
