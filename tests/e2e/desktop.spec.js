import { expect as impatient } from "@playwright/test";
import { press, test } from "./bars.js";

const expect = impatient.configure({ timeout: 60_000 });

/** Waits until about the given share of the desktop is black, as in a terminal window. */
async function expectBlack(page, min, max) {
    const share = () => page.evaluate(() => {
        const canvas = document.querySelector("#screen canvas");
        const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
        let black = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] === 0) black++;
        return black / (data.length / 4);
    });
    await expect.poll(share).toBeGreaterThanOrEqual(min);
    await expect.poll(share).toBeLessThanOrEqual(max);
}

test("runs a desktop with mouse or touch, keyboard and clipboard", async ({ page, isMobile }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => ["error", "warning"].includes(message.type())
        // Caused by reading the pixels below.
        && !message.text().includes("willReadFrequently") && errors.push(message.text()));
    // Browsers differ in what automation may do with the real clipboard.
    await page.addInitScript(() => {
        window.device = "";
        window.ClipboardItem = class { constructor(items) { this.items = items; } };
        Object.defineProperty(navigator, "clipboard", { value: {
            readText: async () => window.device,
            write: async ([item]) => { window.device = await (await item.items["text/plain"]).text(); },
        } });
    });

    await page.goto("./");
    const start = Date.now();
    await page.locator("#mode").getByRole("button", { name: "Desktop" }).click();
    await expect(page.locator("#files-button")).toBeEnabled({ timeout: 90_000 });
    console.log(`desktop after ${((Date.now() - start) / 1000).toFixed(1)} s`);

    // The picture fills the page in its own shape, and all of it is drawn.
    const screen = page.locator("#screen");
    const box = await screen.boundingBox();
    const area = await page.locator("#desktop").boundingBox();
    expect(Math.max(box.width / area.width, box.height / area.height)).toBeGreaterThan(0.98);
    await expectBlack(page, 0, 0.1);

    // The terminal is the second launcher of the taskbar.
    const scale = box.width / await page.locator("#screen canvas").evaluate(canvas => canvas.width);
    const launcher = { x: 117 * scale, y: box.height - 13 * scale };
    if (isMobile) await screen.tap({ position: launcher });
    else await screen.click({ position: launcher });
    await expectBlack(page, 0.2, 1);
    const dialog = page.locator("#files");
    const expectFile = async (name, timeout) => {
        await page.locator("#files-button").click();
        try {
            await expect(dialog.getByRole("button", { name })).toBeVisible({ timeout });
        } finally {
            await dialog.getByRole("button", { name: "Close" }).click();
        }
    };
    // Without characters that need Shift: automated keyboards do not press it.
    const command = "\ncp /etc/hostname typed.txt\n";
    const type = async () => {
        // At the pace of a fast typist: the desktop drops keys that come faster.
        if (!isMobile) return page.keyboard.type(command, { delay: 30 });
        await press(page.getByRole("button", { name: "Keyboard" }), isMobile);
        // As on-screen keyboards do: text without key presses, and words that get corrected.
        await page.locator("#typing").evaluate((input, typed) => {
            const start = input.value;
            for (const text of ["\ncp /etc/hostnams", typed]) {
                input.value = start + text;
                input.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: text }));
            }
        }, command);
        await press(page.getByRole("button", { name: "Keyboard" }), isMobile);
    };
    // Keys pressed before the new window has the focus are lost, so try again.
    await expect(async () => {
        await type();
        await page.waitForTimeout(3_000); // The keys are sent one by one.
        await expectFile("typed.txt", 8_000);
    }).toPass();

    // From outside to inside. The shell waits for Enter after pasted text. On a slow machine the
    // text takes seconds to arrive, so what follows presses Enter until the command has run.
    const paste = async text => {
        await page.evaluate(value => window.device = value, text);
        await press(page.getByRole("button", { name: "Paste" }), isMobile);
    };
    await paste("echo pasted-$((40+2)) \"è\" > pasted.txt");
    await expect(async () => {
        await page.keyboard.press("Enter");
        await expectFile("pasted.txt", 3_000);
    }).toPass();
    for (const [name, content] of [["typed.txt", "os-browser\n"], ["pasted.txt", "pasted-42 è\n"]]) {
        await page.locator("#files-button").click();
        const download = page.waitForEvent("download");
        await dialog.getByRole("button", { name }).click();
        const stream = await (await download).createReadStream();
        let text = "";
        for await (const chunk of stream) text += chunk;
        expect(text).toBe(content);
        await expect(dialog.locator("#files-message")).toBeEmpty();
        await dialog.getByRole("button", { name: "Close" }).click();
    }

    // From inside to outside: a program in the guest offers text.
    await paste("clear; printf 'from inside' | xclip");
    await expect(async () => {
        await page.keyboard.press("Enter");
        await page.waitForTimeout(1_000);
        await press(page.getByRole("button", { name: "Copy" }), isMobile);
        expect(await page.evaluate(() => window.device)).toBe("from inside");
    }).toPass();

    // The choice is remembered, and can be changed.
    page.on("dialog", question => question.accept());
    await page.getByRole("button", { name: "Terminal" }).click();
    await expect(page.locator(".xterm-rows")).toContainText("lost on reload", { timeout: 90_000 });
    await expect(page.locator("#files-button")).toBeEnabled();
    expect(errors).toEqual([]);
    // The reload cancels downloads, which some browsers report. Other script errors still count.
    const crashes = [];
    page.on("pageerror", error => error.message.includes("due to access control checks")
        || crashes.push(error.message));
    await page.reload();
    await expect(page.locator(".xterm-rows")).toContainText("lost on reload", { timeout: 90_000 });
    expect(crashes).toEqual([]);
});

test("the screen works as a trackpad if the user wants", async ({ page, isMobile }) => {
    await page.goto("./?mode=desktop");
    const filesButton = page.locator("#files-button");
    await expect(filesButton).toBeEnabled();
    const option = page.getByRole("checkbox", { name: "Use the screen as a trackpad" });
    const close = page.locator("#files").getByRole("button", { name: "Close" });
    await filesButton.click();
    const button = page.locator("#trackpad-button");
    const pointer = page.locator("#pointer");
    if (!isMobile) {
        await expect(button).toBeHidden();
        return expect(option).toBeHidden();
    }
    await expect(option).not.toBeChecked();
    await close.click();
    await expect(pointer).toBeHidden();

    /** Taps near a corner and returns where the click arrives, as parts of the screen. */
    const tap = async () => {
        const box = await page.locator("#screen").boundingBox();
        // Listens before the tap: at the same time, a busy page can miss it.
        await page.evaluate(() => void (window.clicked = new Promise(resolve => {
            const screen = document.querySelector("#screen");
            screen.addEventListener("mousedown", event => {
                const { left, top, width, height } = screen.getBoundingClientRect();
                resolve([(event.clientX - left) / width, (event.clientY - top) / height].map(part => part.toFixed(1)));
            }, { once: true });
        })));
        await page.touchscreen.tap(box.x + box.width * 0.2, box.y + box.height * 0.2);
        return page.evaluate(() => window.clicked);
    };
    expect(await tap()).toEqual(["0.2", "0.2"]);

    // The button on the screen and the one under Files are the same choice.
    await button.tap();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(pointer).toBeVisible();
    expect(await tap()).toEqual(["0.5", "0.5"]);

    await page.reload();
    await expect(filesButton).toBeEnabled();
    await expect(pointer).toBeVisible();
    await filesButton.click();
    await expect(option).toBeChecked();
    // Once the files are listed, nothing moves any more.
    await expect(page.locator("#files-upload")).toBeEnabled();
    await option.uncheck();
    await expect(pointer).toBeHidden();
    await expect(button).toHaveAttribute("aria-pressed", "false");
});
