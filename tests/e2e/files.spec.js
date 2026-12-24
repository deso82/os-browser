import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { expect as impatient } from "@playwright/test";
import { test } from "./bars.js";

// Emulation is slow, above all in Firefox on a busy machine.
const expect = impatient.configure({ timeout: 30_000 });

/** @param {import("@playwright/test").Page} page */
async function type(page, text) {
    await page.locator(".xterm-screen").click();
    await page.keyboard.type(text);
}

/** Waits until the page accepts input. */
async function ready(page) {
    await expect(page.locator("#files-button")).toBeEnabled({ timeout: 90_000 });
    // The prompt after the welcome text. An older one may have been there before.
    await expect(page.locator(".xterm-rows")).toHaveText(/lost on reload\.\s*user@os-browser:~\$/);
}

test("files survive a reload, and move in and out", async ({ page }) => {
    const screen = page.locator(".xterm-rows");
    const state = page.locator("#save-state");
    await page.goto("./?mode=terminal");
    await ready(page);
    await expect(state).toBeEmpty();
    await type(page, "echo kept-$((40+2)) > note.txt\n");
    await expect(state).toContainText("Saved");

    await page.reload();
    await ready(page);
    await type(page, "cat note.txt\n");
    await expect(screen).toContainText("kept-42");

    const dialog = page.locator("#files");
    await page.locator("#files-button").click();
    const upload = page.waitForEvent("filechooser");
    await dialog.getByRole("button", { name: "Upload here" }).click();
    await (await upload).setFiles({ name: "up load.txt", mimeType: "text/plain", buffer: Buffer.from("uploaded") });
    await expect(dialog.locator("#files-message")).toContainText("Uploaded up load.txt");

    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "note.txt" }).click();
    expect((await download).suggestedFilename()).toBe("note.txt");
    expect(await readFile(await (await download).path(), "utf8")).toBe("kept-42\n");

    const backup = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Export backup" }).click();
    expect((await backup).suggestedFilename()).toMatch(/^os-browser-\d{4}-\d\d-\d\d\.tar\.zst$/);
    const archive = await readFile(await (await backup).path());

    await page.evaluate(() => localStorage.setItem("os-browser-relay", "wss://relay.test/"));
    page.on("dialog", question => question.accept());
    await expect(dialog.getByRole("button", { name: "Erase everything" })).toBeEnabled();
    await Promise.all([
        page.waitForEvent("load"),
        dialog.getByRole("button", { name: "Erase everything" }).click(),
    ]);
    await ready(page);
    expect(await page.evaluate(() => localStorage.getItem("os-browser-relay"))).toBeNull();
    await type(page, "ls\n");
    await expect(screen).toContainText(/\$ ls\s/);
    await expect(screen).not.toContainText("note.txt");

    await page.locator("#files-button").click();
    const restore = page.waitForEvent("filechooser");
    await dialog.getByRole("button", { name: "Import backup" }).click();
    await (await restore).setFiles({ name: "backup.tar.zst", mimeType: "application/zstd", buffer: archive });
    await expect(dialog.locator("#files-message")).toHaveText("Backup imported.");
    await dialog.getByRole("button", { name: "Close" }).click();
    await type(page, "clear; cat note.txt 'up load.txt'\n");
    await expect(screen).toContainText("kept-42");
    await expect(screen).toContainText("uploaded");
});

test("a second tab does not save", async ({ page, context }) => {
    await page.goto("./?mode=terminal");
    await ready(page);
    const second = await context.newPage();
    await second.goto("./?mode=terminal");
    await ready(second);
    await expect(second.locator("#save-state")).toContainText("Open in another tab");
});

test("starts and runs known programs without a network", async ({ page }, { parallelIndex }) => {
    test.skip(!!process.env.BASE_URL, "needs a server that it can stop");
    const port = 8090 + parallelIndex;
    const server = spawn(process.execPath, ["scripts/serve.mjs"], { env: { ...process.env, PORT: String(port) } });
    try {
        await new Promise(resolve => server.stdout.once("data", resolve));
        const screen = page.locator(".xterm-rows");
        await page.goto(`http://localhost:${port}/os-browser/?mode=terminal`);
        await ready(page);
        await type(page, "while pgrep -f login.-[i] >/dev/null; do sleep 1; done; dpkg --version | head -1; echo offline-$((40+2)) > note.txt\n");
        // The command waits for the page to have read the basic tools, which alone can take half a minute.
        await expect(screen).toContainText("package management program", { timeout: 90_000 });
        await expect(page.locator("#save-state")).toContainText("Saved");

        const stopped = new Promise(resolve => server.once("exit", resolve));
        server.kill();
        await stopped;
        await page.reload();
        await ready(page);
        await type(page, "cat note.txt; dpkg --version | head -1\n");
        await expect(screen).toContainText("offline-42");
        await expect(screen).toContainText("package management program");
    } finally {
        server.kill();
    }
});

test("fetches the files of common programs ahead", async ({ page }) => {
    await page.goto("./?mode=terminal");
    await ready(page);
    const missing = () => page.evaluate(async () => {
        const names = await (await fetch("debian/preload.json")).json();
        const cache = await caches.open("os-browser-image-1");
        const kept = new Set((await cache.keys()).map(({ url }) => url.split("/").pop()));
        return { all: names.length > 100, missing: names.filter(name => !kept.has(name)).length };
    });
    await expect.poll(missing, { timeout: 120_000 }).toEqual({ all: true, missing: 0 });
});
