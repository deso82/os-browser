// The network of the guest goes through a Wisp relay (https://github.com/MercuryWorkshop/wisp-protocol):
// a browser cannot open ordinary connections itself. The user chooses the relay; there is none by default.

const KEY = "os-browser-relay";

/**
 * The address in the form the emulator expects, or "" if it is not usable.
 * The page is served over HTTPS, so only a relay on this computer may be unencrypted.
 * @param {string} text
 */
export function relayAddress(text) {
    let url;
    try {
        url = new URL(text.trim().replace(/^wisp(s?):/i, "ws$1:"));
    } catch {
        return "";
    }
    if (url.protocol !== "wss:" && !(url.protocol === "ws:" && url.hostname === "localhost")) return "";
    // Wisp addresses end with a slash.
    const path = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
    return `${url.protocol === "wss:" ? "wisps" : "wisp"}://${url.host}${path}${url.search}`;
}

export function storedRelay() {
    try {
        return relayAddress(localStorage.getItem(KEY) ?? "");
    } catch {
        return ""; // Storage may be blocked.
    }
}

/** @param {string} address "" turns the network off */
export function storeRelay(address) {
    if (address) localStorage.setItem(KEY, address);
    else localStorage.removeItem(KEY);
}
