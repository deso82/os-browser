// The choice of the edition, and between the terminal and the desktop.

import { EDITIONS } from "../config.js";

/** @typedef {import("../config.js").Edition} Edition */
/** @typedef {import("../config.js").Mode} Mode */
/** @typedef {{edition: Edition, mode: Mode}} Choice */

const EDITION_KEY = "os-browser-edition";
const MODE_KEY = "os-browser-mode";

/** @param {string | null | undefined} text @returns {Edition | null} */
export const parseEdition = text => text && Object.hasOwn(EDITIONS, text) ? /** @type {Edition} */ (text) : null;

/** @param {string | null | undefined} text @returns {Mode | null} */
export const parseMode = text => text === "terminal" || text === "desktop" ? text : null;

/**
 * @param {string | null | undefined} edition
 * @param {string | null | undefined} mode
 * @returns {{edition: Edition, mode: Mode | null}} without a mode if the user has to choose
 */
export function parseChoice(edition, mode) {
    const known = parseEdition(edition) ?? "standard";
    const modes = EDITIONS[known];
    const wanted = parseMode(mode);
    return { edition: known, mode: modes.length === 1 ? modes[0] : wanted };
}

/** What the address ("?edition=dev&mode=desktop") or an earlier visit says. */
export function knownChoice() {
    const asked = new URLSearchParams(location.search);
    /** @param {string} key */
    const stored = key => {
        try {
            return localStorage.getItem(key);
        } catch {
            return null; // No storage allowed.
        }
    };
    return parseChoice(parseEdition(asked.get("edition")) ?? stored(EDITION_KEY),
        parseMode(asked.get("mode")) ?? stored(MODE_KEY));
}

/** @param {Choice | null} choice null to ask again */
export function rememberChoice(choice) {
    try {
        if (choice) {
            localStorage.setItem(EDITION_KEY, choice.edition);
            localStorage.setItem(MODE_KEY, choice.mode);
        } else {
            localStorage.removeItem(EDITION_KEY);
            localStorage.removeItem(MODE_KEY);
        }
    } catch {
        // Asked again next time.
    }
}

/**
 * Asks what to start.
 * @param {HTMLDialogElement} dialog
 * @param {Edition} edition the one to suggest
 * @param {(edition: Edition) => Promise<Partial<Record<Mode, {size: number}>>>} manifest
 * @returns {Promise<Choice>}
 */
export function askChoice(dialog, edition, manifest) {
    /** @param {Edition} chosen */
    function show(chosen) {
        edition = chosen;
        for (const mode of /** @type {Mode[]} */ (["terminal", "desktop"])) {
            const button = /** @type {HTMLButtonElement} */ (dialog.querySelector(`[value="${mode}"]`));
            button.hidden = !EDITIONS[chosen].includes(mode);
            /** @type {HTMLElement} */ (button.querySelector("small")).textContent = "";
        }
        manifest(chosen).then(states => {
            if (edition !== chosen) return;
            for (const [mode, { size }] of Object.entries(states)) {
                // The page and the first files come on top of the snapshot.
                /** @type {HTMLElement} */ (dialog.querySelector(`[value="${mode}"] small`)).textContent
                    = `Downloads about ${Math.round(size / 1e6 + 5)} MB`;
            }
        }).catch(() => {}); // Offline or without snapshots. The choice works anyway.
    }
    const inputs = /** @type {HTMLInputElement[]} */ (Array.from(dialog.querySelectorAll("[name=edition]")));
    for (const input of inputs) {
        input.checked = input.value === edition;
        input.addEventListener("change", () => show(parseEdition(input.value) ?? "standard"));
    }
    show(edition);
    return new Promise(resolve => {
        // There is nothing behind the dialog to go back to.
        dialog.addEventListener("cancel", event => event.preventDefault());
        // Chrome closes it anyway when Escape is pressed repeatedly.
        const reopen = () => dialog.showModal();
        dialog.addEventListener("close", reopen);
        for (const button of Array.from(dialog.querySelectorAll("button"))) {
            button.addEventListener("click", () => {
                const mode = parseMode(button.value);
                if (!mode) return;
                dialog.removeEventListener("close", reopen);
                dialog.close();
                rememberChoice({ edition, mode });
                resolve({ edition, mode });
            });
        }
        dialog.showModal();
    });
}
