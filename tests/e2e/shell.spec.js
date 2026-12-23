import { expect, test } from "@playwright/test";

const PROMPT = "user@os-browser:~$";

/** @param {import("@playwright/test").Page} page */
async function type(page, text) {
    await page.locator(".xterm-screen").click();
    await page.keyboard.type(text);
}

test("starts from the snapshot and runs commands", async ({ page, isMobile }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => ["error", "warning"].includes(message.type()) && errors.push(message.text()));

    const start = Date.now();
    await page.goto("./?mode=terminal");
    const screen = page.locator(".xterm-rows");
    await expect(screen).toContainText(PROMPT, { timeout: 60_000 });
    console.log(`prompt after ${((Date.now() - start) / 1000).toFixed(1)} s`);
    await expect(page.locator("#status")).toBeHidden();
    await expect(screen).toHaveText(/^\s*Debian 12/);

    await type(page, "echo answer=$((6*7))\n");
    await expect(screen).toContainText("answer=42");
    await type(page, "printf '\\342\\202\\254uro\\n'\n");
    await expect(screen).toContainText("€uro");

    const keys = page.locator("#keys");
    if (isMobile) {
        // Ctrl+C before the program has started would miss it.
        await type(page, "sh -c 'echo star''ted; exec cat'\n");
        await expect(screen).toContainText("started");
        await keys.getByRole("button", { name: "Ctrl" }).click();
        await page.keyboard.type("c");
        // The keys below are for the shell, so wait until it is back.
        await expect(screen).toContainText(/\^C.*user@os-browser/);
        await keys.getByRole("button", { name: "Up" }).click();
        await keys.getByRole("button", { name: "Up" }).click();
        await page.keyboard.type("\n");
        await expect(screen).toContainText(/€uro.*€uro/s);
    } else {
        await expect(keys).toBeHidden();
    }

    await page.setViewportSize({ width: 360, height: 500 });
    // The new size takes a moment to reach the guest.
    await expect(async () => {
        await type(page, "clear; echo \"size=$(stty size | tr ' ' x).\"\n");
        await expect(screen).toContainText(/size=\d+x\d+\./, { timeout: 5_000 });
        const [, rows, cols] = (await screen.innerText()).match(/size=(\d+)x(\d+)\./);
        expect(Number(rows)).toBe(await screen.locator("> div").count());
        expect(Number(cols)).toBeLessThan(50);
    }).toPass({ timeout: 30_000 });
    expect(errors).toEqual([]);
});

test("boots Debian when there is no snapshot", async ({ page }) => {
    // Ask the server for a missing file. page.route() would do, but in WebKit it breaks v86's blob worker.
    await page.addInitScript(() => {
        const original = window.fetch;
        window.fetch = (url, options) => original(String(url).replace("manifest.json", "missing.json"), options);
    });
    const missing = page.waitForResponse("**/debian/missing.json");
    await page.goto("./?mode=terminal");
    expect((await missing).status()).toBe(404);
    const screen = page.locator(".xterm-rows");
    await expect(screen).toContainText(PROMPT, { timeout: 300_000 });
    await expect(page.locator("#status")).toBeHidden({ timeout: 60_000 });
    await type(page, "echo answer=$((6*7))\n");
    await expect(screen).toContainText("answer=42");
});

test("does not start inside a frame", async ({ page }) => {
    await page.goto("./icons/icon-192.png");
    await page.evaluate(() => {
        const frame = document.createElement("iframe");
        frame.src = "../";
        document.body.append(frame);
    });
    await expect(page.frameLocator("iframe").locator("#status")).toHaveText("Open OS Browser in its own tab.");
});
