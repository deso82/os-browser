import { enableTouch } from "./pointer.js";
import { createTyping, SCANCODES } from "./typing.js";

/** Below this, windows and dialogs of the guest do not fit. */
const MIN_SIDE = 480;
/** The video memory holds about 2 million pixels; fewer are faster to draw. */
const MAX_PIXELS = 1_000_000;
const RESIZE_DELAY_MS = 400;
const TRACKPAD_KEY = "os-browser-trackpad";

/** Keyboard layouts by browser language. The user can change it in the menu of the desktop. */
/** @type {Record<string, string>} */
const LAYOUTS = { it: "it", de: "de", fr: "fr", es: "es", pt: "pt" };

/**
 * The guest's screen size for an area of the page: the same shape, but not too small or large.
 * @param {number} width
 * @param {number} height
 */
export function guestSize(width, height) {
    let scale = Math.max(1, MIN_SIDE / Math.min(width, height));
    scale = Math.min(scale, Math.sqrt(MAX_PIXELS / (width * height)));
    return {
        width: Math.max(320, Math.floor(width * scale / 8) * 8),
        height: Math.max(200, Math.floor(height * scale / 2) * 2),
    };
}

/** @param {string} language for example "it-IT" */
export function layoutFor(language) {
    if (/^en-(GB|IE)/i.test(language)) return "gb";
    return LAYOUTS[language.slice(0, 2).toLowerCase()] ?? "us";
}

/**
 * Shows the desktop and connects keyboard and touch.
 * @param {object} options
 * @param {import("../vm/emulator.js").Guest} options.guest
 * @param {HTMLElement} options.screen the element given to the emulator
 * @param {HTMLElement} options.area what the screen may fill
 * @param {HTMLElement} options.bar the bar for keys that on-screen keyboards lack
 */
export function createScreen({ guest, screen, area, bar }) {
    let size = { width: 1024, height: 768 }; // As in the snapshot.

    /** Fits the picture into the area. The element must match the picture, as it defines the pointer position. */
    function fit() {
        const scale = Math.min(area.clientWidth / size.width, area.clientHeight / size.height);
        screen.style.width = `${Math.floor(size.width * scale)}px`;
        screen.style.height = `${Math.floor(size.height * scale)}px`;
    }
    guest.onScreenSize((width, height) => {
        size = { width, height };
        fit();
    });

    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    let wanted = "";
    async function resizeGuest() {
        if (!area.clientWidth || !area.clientHeight) return;
        const next = guestSize(area.clientWidth, area.clientHeight);
        const key = `${next.width}x${next.height}`;
        if (key === wanted) return;
        wanted = key;
        await guest.request("resize_desktop", next, 60_000).catch(error => {
            wanted = "";
            console.warn(error);
        });
    }
    // The on-screen keyboard also changes the area. Resizing all windows for it would be
    // slow and confusing, so the picture only shrinks.
    new ResizeObserver(() => {
        fit();
        clearTimeout(timer);
        if (document.activeElement !== typing.input) timer = setTimeout(resizeGuest, RESIZE_DELAY_MS);
    }).observe(area);

    const option = /** @type {HTMLInputElement} */ (document.getElementById("trackpad"));
    try {
        option.checked = localStorage.getItem(TRACKPAD_KEY) === "on";
    } catch {
        // No storage allowed.
    }
    // The same choice, always in sight.
    const button = /** @type {HTMLElement} */ (document.getElementById("trackpad-button"));
    const pointer = /** @type {HTMLElement} */ (document.getElementById("pointer"));
    const showTrackpad = () => {
        button.setAttribute("aria-pressed", String(option.checked));
        pointer.hidden = !option.checked;
    };
    button.addEventListener("pointerdown", event => event.preventDefault());
    button.addEventListener("click", () => {
        option.click();
        button.blur(); // Or the keys do not reach Debian.
    });
    option.addEventListener("change", () => {
        showTrackpad();
        try {
            localStorage.setItem(TRACKPAD_KEY, option.checked ? "on" : "off");
        } catch {
            // Off again next time.
        }
    });
    // Only touch screens need it, also those of devices with a mouse.
    const touch = matchMedia("(any-pointer: coarse)").matches;
    /** @type {HTMLElement} */ (option.parentElement).hidden = button.hidden = !touch;
    if (touch) showTrackpad();
    enableTouch(screen, () => option.checked && touch, pointer);
    const typing = createTyping(guest);
    area.append(typing.input);

    let ctrl = false;
    /** @param {string} label @param {string} name @param {(button: HTMLButtonElement) => void} action */
    function addKey(label, name, action) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.setAttribute("aria-label", name);
        // Keep the focus, or the on-screen keyboard closes.
        button.addEventListener("pointerdown", event => event.preventDefault());
        button.addEventListener("click", () => action(button));
        bar.append(button);
    }
    addKey("⌨", "Keyboard", () => {
        if (document.activeElement === typing.input) typing.input.blur();
        else typing.input.focus();
    });
    for (const [label, name] of [["Esc", "Esc"], ["Tab", "Tab"]]) addKey(label, name, () => guest.pressKey(SCANCODES[name]));
    addKey("Ctrl", "Ctrl", button => {
        ctrl = !ctrl;
        button.setAttribute("aria-pressed", String(ctrl));
        typing.holdCtrl(ctrl ? () => {
            ctrl = false;
            button.setAttribute("aria-pressed", "false");
        } : null);
    });
    for (const [label, name] of [["←", "Left"], ["↓", "Down"], ["↑", "Up"], ["→", "Right"]]) {
        addKey(label, name, () => guest.pressKey(SCANCODES[name]));
    }

    // Touch typing is sent as if from a US keyboard, so the layout only follows real keyboards.
    const layout = matchMedia("(pointer: coarse)").matches ? "us" : layoutFor(navigator.language);
    if (layout !== "us") guest.request("keyboard_layout", { layout }).catch(console.warn);

    return { fit, resize: resizeGuest };
}
