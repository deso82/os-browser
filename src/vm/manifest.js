import { GUEST } from "../config.js";

/** @typedef {import("../config.js").Mode} Mode */
/** @typedef {{path: string, size: number}} Snapshot path relative to the site root, size in bytes */

/** @param {any} data @returns {Record<Mode, Snapshot>} */
export function parseManifest(data) {
    return /** @type {Record<Mode, Snapshot>} */ (Object.fromEntries(["terminal", "desktop"].map(mode => {
        const { path, size } = data?.states?.[mode] ?? {};
        if (data?.schema !== 2 || !/^debian\/state-[0-9a-f]+-[a-z]+\.bin\.zst$/.test(path) || !(size > 0)) {
            throw new Error("Unknown manifest format");
        }
        return [mode, { path, size }];
    })));
}

/** @param {(path: string) => string} asset */
export async function loadManifest(asset) {
    // Pages lets browsers cache files for 10 minutes; an old manifest would name a deleted snapshot.
    const response = await fetch(asset(GUEST.manifest), { cache: "no-cache" });
    if (!response.ok) throw new Error(`Manifest: HTTP ${response.status}`);
    return parseManifest(await response.json());
}
