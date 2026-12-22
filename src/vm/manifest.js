import { GUEST } from "../config.js";

/**
 * @param {any} data
 * @returns {{state: string}} the path of the snapshot, relative to the site root
 */
export function parseManifest(data) {
    if (data?.schema !== 1 || !/^debian\/state-[0-9a-f]+\.bin\.zst$/.test(data.state)) {
        throw new Error("Unknown manifest format");
    }
    return { state: data.state };
}

/** @param {(path: string) => string} asset */
export async function loadManifest(asset) {
    // Pages lets browsers cache files for 10 minutes; an old manifest would name a deleted snapshot.
    const response = await fetch(asset(GUEST.manifest), { cache: "no-cache" });
    if (!response.ok) throw new Error(`Manifest: HTTP ${response.status}`);
    return parseManifest(await response.json());
}
