import { expect, test } from "@playwright/test";

test("boots to a shell and runs a command", async ({ page }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => message.type() === "error" && errors.push(message.text()));

    await page.goto("./");
    const screen = page.locator(".xterm-rows");
    await expect(screen).toContainText("root@os-browser:~#", { timeout: 90_000 });
    await expect(page.locator("#status")).toBeHidden();

    await page.locator(".xterm-screen").click();
    await page.keyboard.type("echo answer=$((6*7))\n");
    await expect(screen).toContainText("answer=42");
    expect(errors).toEqual([]);
});
