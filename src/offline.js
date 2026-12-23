/**
 * Starts the service worker (sw.js), which keeps everything the page downloads.
 * Waits until it is in charge, so that the first visit's downloads are kept too.
 */
export async function enableOffline() {
    if (!("serviceWorker" in navigator)) return;
    try {
        const first = !navigator.serviceWorker.controller;
        /** @type {Promise<void>} */
        const inCharge = new Promise(resolve => {
            navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true });
            setTimeout(resolve, 3_000);
        });
        await navigator.serviceWorker.register("sw.js");
        if (!first) return;
        await inCharge;
        // These were loaded before the service worker existed. Fetching them again passes through it.
        const loaded = performance.getEntriesByType("resource").map(entry => entry.name)
            .filter(url => url.startsWith(new URL("./", location.href).href));
        // Not awaited: the start need not wait for this.
        Promise.all(["./", ...loaded].map(url => fetch(url))).catch(console.warn);
    } catch (error) {
        console.warn("Offline use is not available.", error);
    }
}
