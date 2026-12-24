import { expect as impatient } from "@playwright/test";
import { test } from "./bars.js";

// Needs the images of all editions: "image/build.sh dev", "image/make-state.mjs dev", and the same for "kids".
const expect = impatient.configure({ timeout: 60_000 });

const filesReady = page => expect(page.locator("#files-button")).toBeEnabled();

/** Waits until the terminal accepts input: a prompt may be there before, and what is typed then is lost. */
async function terminalReady(page) {
    await filesReady(page);
    await expect(page.locator(".xterm-rows")).toHaveText(/lost on reload\.\s*user@os-browser:~\$/);
}

async function makeFolder(page, name) {
    await page.locator("#files-button").click();
    const dialog = page.locator("#files");
    const chooser = page.waitForEvent("filechooser");
    await dialog.getByRole("button", { name: "Upload here" }).click();
    await (await chooser).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(dialog.getByRole("button", { name })).toBeVisible();
}

test("the developer edition has more tools @editions", async ({ page }) => {
    await page.goto("./");
    const choice = page.locator("#mode");
    await choice.getByRole("radio", { name: /Developer/ }).check();
    await expect(choice.getByRole("button", { name: "Terminal" })).toContainText("Downloads about");
    await choice.getByRole("button", { name: "Terminal" }).click();
    const screen = page.locator(".xterm-rows");
    await terminalReady(page);
    await page.locator(".xterm-screen").click();
    await page.keyboard.type("node -p '6*7+\"n\"'; php -r 'echo 6*8, \"p\\n\";'; ruby -e 'puts \"#{6*9}r\"'\n");
    // Each language is downloaded on its first use, which takes most of a minute on an idle machine.
    for (const result of ["42n", "48p", "54r"]) await expect(screen).toContainText(result, { timeout: 180_000 });
});

test("the kids edition keeps to itself @editions", async ({ page }) => {
    page.on("dialog", question => void question.accept());
    await page.goto("./?edition=kids#room=abcd-efgh-2345");
    await filesReady(page);
    await expect(page.locator("#desktop")).toBeVisible();
    for (const id of ["chat-button", "network-button", "mode-button", "erase", "chat"]) {
        await expect(page.locator(`#${id}`)).toBeHidden();
    }
    await makeFolder(page, "kids.txt");

    await page.getByRole("button", { name: "Change edition" }).click();
    await page.locator("#mode").getByRole("button", { name: "Terminal" }).click();
    await filesReady(page);
    await page.locator("#files-button").click();
    await expect(page.locator("#files-path")).not.toBeEmpty();
    await expect(page.locator("#files").getByRole("button", { name: "kids.txt" })).toBeHidden();

    await page.goto("./?edition=kids");
    await filesReady(page);
    await page.locator("#files-button").click();
    await expect(page.locator("#files").getByRole("button", { name: "kids.txt" })).toBeVisible();
});

test("tools can be removed and brought back @editions", async ({ page }) => {
    page.on("dialog", question => void question.accept());
    await page.goto("./?edition=dev&mode=terminal");
    const screen = page.locator(".xterm-rows");
    const dialog = page.locator("#tools");
    const setLua = async wanted => {
        await filesReady(page);
        await page.locator("#files-button").click();
        await page.getByRole("button", { name: "Choose tools" }).click();
        await dialog.getByRole("checkbox", { name: "Lua" }).setChecked(wanted);
        const loaded = page.waitForEvent("load");
        await dialog.getByRole("button", { name: "Apply" }).click();
        await loaded;
        await terminalReady(page);
        await page.locator(".xterm-screen").click();
        await page.keyboard.type("lua5.4 -e 'print(6*7 .. \"n\")'; sqlite3 --version >/dev/null && echo sql$((1+1))\n");
        await expect(screen).toContainText("sql2");
    };
    await setLua(false);
    await expect(screen).toContainText("command not found");
    await setLua(true);
    await expect(screen).toContainText("42n");
});

test("a tool with a taskbar button can be removed from the desktop @editions", async ({ page }) => {
    /** @type {string[]} */
    const warnings = [];
    page.on("console", message => {
        if (message.text().includes("Cannot remove tools")) warnings.push(message.text());
    });
    await page.addInitScript(() => localStorage.setItem("os-browser-removed-kids", '["paint"]'));
    await page.goto("./?edition=kids");
    await filesReady(page);
    await page.locator("#files-button").click();
    await page.getByRole("button", { name: "Choose tools" }).click();
    const dialog = page.locator("#tools");
    await expect(dialog.getByRole("checkbox", { name: "Tux Paint" })).not.toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Chess" })).toBeChecked();
    expect(warnings).toEqual([]);
});

test("the selector in the top bar changes the edition @editions", async ({ page }) => {
    // In the log of a failed run, this says why the page fell back or gave up.
    page.on("console", message => {
        if (["warning", "error"].includes(message.type())) console.log(`page: ${message.text().slice(0, 300)}`);
    });
    let agree = false;
    page.on("dialog", question => void (agree ? question.accept() : question.dismiss()));
    await page.goto("./?edition=standard&mode=terminal");
    await terminalReady(page);
    const select = page.getByRole("combobox", { name: "Edition" });

    await select.selectOption("dev");
    await expect(select).toHaveValue("standard");

    agree = true;
    const loaded = page.waitForEvent("load");
    await select.selectOption("kids");
    await loaded;
    await filesReady(page);
    await expect(select).toHaveValue("kids");
    await expect(page.locator("#desktop")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 700 });
    await expect(select).toBeHidden();
});
