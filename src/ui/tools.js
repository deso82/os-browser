// The window to remove tools that are not needed. The choice is kept in this browser, and
// applied each time the machine starts, as only the home folder outlives a reload.

/** @typedef {{id: string, name: string}} Tool */

/** @param {import("../config.js").Edition} edition */
const key = edition => `os-browser-removed-${edition}`;

/** @param {string | null} text @returns {string[]} */
export function parseRemoved(text) {
    try {
        const ids = JSON.parse(text ?? "[]");
        return Array.isArray(ids) ? ids.filter(id => typeof id === "string") : [];
    } catch {
        return [];
    }
}

/** @param {import("../config.js").Edition} edition */
export function removedTools(edition) {
    try {
        return parseRemoved(localStorage.getItem(key(edition)));
    } catch {
        return []; // No storage allowed.
    }
}

/** @param {string} id */
const element = id => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {object} options
 * @param {import("../config.js").Edition} options.edition
 * @param {Tool[]} options.tools
 * @param {() => Promise<void>} options.restart saves the files and reloads the page
 */
export function createTools({ edition, tools, restart }) {
    const dialog = /** @type {HTMLDialogElement} */ (element("tools"));
    const message = element("tools-message");
    const removed = removedTools(edition);
    const boxes = tools.map(({ id, name }) => {
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = id;
        label.append(box, ` ${name}`);
        element("tools-list").append(label);
        return box;
    });
    element("tools-form").addEventListener("submit", async event => {
        event.preventDefault();
        if (!confirm("This restarts Debian and closes all programs. Your home folder is kept.")) return;
        try {
            localStorage.setItem(key(edition), JSON.stringify(boxes.filter(box => !box.checked).map(box => box.value)));
        } catch {
            message.textContent = "This browser does not allow storage, so the choice cannot be kept.";
            return;
        }
        await restart();
    });
    element("tools-close").addEventListener("click", () => dialog.close());
    // Opens above the Files window, which gives the keyboard back when it closes.
    element("tools-button").addEventListener("click", () => {
        for (const box of boxes) box.checked = !removed.includes(box.value);
        message.textContent = "";
        dialog.showModal();
    });
    element("tools-button").hidden = !tools.length;
}
