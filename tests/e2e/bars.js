import { test as base } from "@playwright/test";

/**
 * Opens both bars, as a user who uses their buttons would leave them.
 * @param {import("@playwright/test").BrowserContext} context
 */
export const openBars = context => context.addInitScript(() => {
    if (!localStorage.getItem("os-browser-bars")) {
        localStorage.setItem("os-browser-bars", '{"top":true,"bottom":true}');
    }
});

export const test = base.extend({
    async context({ context }, use) {
        await openBars(context);
        // In the log of a failed run, this says why the page fell back or gave up.
        context.on("console", message => {
            if (["warning", "error"].includes(message.type())) console.log(`page: ${message.text().slice(0, 300)}`);
        });
        await use(context);
    },
});

/**
 * Presses a button as the device does. A tap is not the same as a click: Safari drops the click
 * of a tap if the page has cancelled the wrong event.
 * @param {import("@playwright/test").Locator} button
 * @param {boolean} isMobile
 */
export const press = (button, isMobile) => isMobile ? button.tap() : button.click();
