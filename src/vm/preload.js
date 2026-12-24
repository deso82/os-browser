// Fetches the files of common programs after the start, so they open without waiting for
// the network. The service worker keeps them (sw.js).

import { editionFile, GUEST } from "../config.js";
import { asset } from "./emulator.js";

/** Few, as programs that are being started need the network too. */
const AT_ONCE = 2;

/** @param {import("../config.js").Edition} edition */
export async function preload(edition) {
    const connection = /** @type {any} */ (navigator).connection;
    // Without the service worker nothing would be kept.
    if (connection?.saveData || !navigator.serviceWorker?.controller) return;
    const response = await fetch(asset(editionFile("debian/preload.json", edition)));
    if (!response.ok) return;
    const names = /** @type {string[]} */ (await response.json());
    let next = 0;
    async function worker() {
        while (next < names.length) {
            const file = await fetch(asset(GUEST.fsFiles + names[next++]), { priority: "low" });
            await file.arrayBuffer();
        }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
}
