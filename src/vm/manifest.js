import { editionFile, EDITIONS, GUEST } from "../config.js";

/** @typedef {import("../config.js").Edition} Edition */
/** @typedef {import("../config.js").Mode} Mode */
/** @typedef {{path: string, size: number}} Snapshot path relative to the site root, size in bytes */

/**
 * @param {any} data
 * @param {Mode[]} modes the snapshots there must be
 * @returns {Partial<Record<Mode, Snapshot>>}
 */
export function parseManifest(data, modes) {
    return Object.fromEntries(modes.map(mode => {
        const { path, size } = data?.states?.[mode] ?? {};
        if (data?.schema !== 2 || !/^debian\/state-[0-9a-f]+-[a-z]+\.bin\.zst$/.test(path) || !(size > 0)) {
            throw new Error("Unknown manifest format");
        }
        return [mode, { path, size }];
    }));
}

/** @param {(path: string) => string} asset @param {Edition} edition */
export async function loadManifest(asset, edition) {
    // Pages lets browsers cache files for 10 minutes; an old manifest would name a deleted snapshot.
    const response = await fetch(asset(editionFile(GUEST.manifest, edition)), { cache: "no-cache" });
    if (!response.ok) throw new Error(`Manifest: HTTP ${response.status}`);
    return parseManifest(await response.json(), EDITIONS[edition]);
}
