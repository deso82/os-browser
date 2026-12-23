// Service worker: makes the page start and run without a network.
//
// - Image files and snapshots never change under the same name: cache first.
// - Everything else: network first, so a new version is used at once.

// All sites of one GitHub account share an origin, hence the prefix.
const PREFIX = "os-browser-";
const PAGE = `${PREFIX}page-1`;
const IMAGE = `${PREFIX}image-1`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => event.waitUntil((async () => {
    for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && name !== PAGE && name !== IMAGE) await caches.delete(name);
    }
    await self.clients.claim();
})()));

self.addEventListener("fetch", event => {
    const { request } = event;
    if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
    const path = request.url.slice(self.registration.scope.length);
    event.respondWith(/^debian\/(files\/|state-)/.test(path) ? cacheFirst(event, path) : networkFirst(event));
});

async function cacheFirst(event, path) {
    const cache = await caches.open(IMAGE);
    const cached = await cache.match(event.request);
    if (cached) return cached;

    // The first snapshot of another build belongs to a new image. What is stored now can go when it has arrived.
    const build = path.match(/^debian\/state-[0-9a-f]+-/)?.[0];
    const stored = build ? await cache.keys() : [];
    const outdated = stored.some(({ url }) => url.includes(build)) ? [] : stored;
    const response = await fetch(event.request);
    if (response.status === 200) {
        const copy = response.clone();
        event.waitUntil((async () => {
            await cache.put(event.request, copy);
            for (const request of outdated) await cache.delete(request);
        })().catch(error => console.warn("Not kept for offline use:", path, error)));
    }
    return response;
}

async function networkFirst(event) {
    const cache = await caches.open(PAGE);
    // The start page works the same with "?boot" or "?mode=desktop".
    const key = event.request.url.split(/[?#]/)[0];
    try {
        // "no-cache" asks the server whether the browser's copy is still current.
        const response = await fetch(event.request.url, { cache: "no-cache" });
        if (response.status === 200) {
            event.waitUntil(cache.put(key, response.clone()).catch(console.warn));
        }
        return response;
    } catch (error) {
        const cached = await cache.match(key);
        if (cached) return cached;
        throw error;
    }
}
