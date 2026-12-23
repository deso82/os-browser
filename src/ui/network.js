// The Network window: turn the guest's network on by naming a relay.

import { relayAddress, storedRelay, storeRelay } from "../net/relay.js";

/** @param {string} id */
const element = id => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {object} options
 * @param {() => void} options.onOpen
 * @param {() => void} options.onClose
 * @param {() => Promise<void>} options.restart saves the files and reloads the page
 */
export function createNetwork({ onOpen, onClose, restart }) {
    const dialog = /** @type {HTMLDialogElement} */ (element("network"));
    const button = /** @type {HTMLButtonElement} */ (element("network-button"));
    const input = /** @type {HTMLInputElement} */ (element("network-relay"));
    const message = element("network-message");
    const current = storedRelay();
    if (current) button.textContent = "Net ✓";
    element("network-off").hidden = !current;

    /** @param {string} address */
    async function apply(address) {
        if (!confirm("This restarts the machine. Your home folder is kept; anything else is lost.")) return;
        try {
            storeRelay(address);
        } catch {
            message.textContent = "This browser does not allow storage, so the network cannot be turned on.";
            return;
        }
        await restart();
    }

    element("network-form").addEventListener("submit", event => {
        event.preventDefault();
        const address = relayAddress(input.value);
        if (!address) message.textContent = "Enter an address that starts with wss:// or wisps://";
        else apply(address);
    });
    element("network-off").addEventListener("click", () => apply(""));
    element("network-close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", onClose);
    button.addEventListener("click", () => {
        input.value = current;
        message.textContent = "";
        onOpen();
        dialog.showModal();
    });
    button.disabled = false;
}
