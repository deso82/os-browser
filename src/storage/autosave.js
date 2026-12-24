/** Time between checks for changes. Slow checks of big folders are spaced out further. */
const PAUSE_MS = 5_000;
const PAUSE_FACTOR = 20;
const EXPORT_TIMEOUT_MS = 10 * 60_000;

/**
 * @typedef {object} Source
 * @property {(command: string, args?: object, timeoutMs?: number) => Promise<any>} request
 * @property {(path: string) => Promise<Uint8Array>} readFile
 */

/**
 * Fetches an archive of the home folder from the guest.
 * @param {Source} guest
 * @param {string} [unless] token of the state that needs no archive
 * @returns {Promise<{token: string, data?: Uint8Array}>}
 */
export async function exportHome(guest, unless) {
    const { token, path } = await guest.request("export_home", { unless }, EXPORT_TIMEOUT_MS);
    if (!path) return { token };
    try {
        return { token, data: await guest.readFile(path) };
    } finally {
        guest.request("discard", { path }).catch(console.warn);
    }
}

/**
 * Saves the home folder whenever it has changed.
 * @param {object} options
 * @param {Source} options.guest
 * @param {string} [options.token] the state that is already saved
 * @param {(data: Uint8Array) => Promise<void>} options.store
 * @param {(error?: unknown) => void} options.onResult after every save and every failure
 * @param {number} [options.pauseMs]
 */
export function createAutosave({ guest, token, store, onResult, pauseMs = PAUSE_MS }) {
    let stopped = false;
    /** @type {Promise<void> | undefined} */
    let active;
    /** @type {Promise<void> | undefined} the check after the active one */
    let queued;
    let failed = false;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;

    async function run() {
        clearTimeout(timer);
        const start = performance.now();
        try {
            const home = await exportHome(guest, token);
            if (home.data && !stopped) {
                await store(home.data);
                token = home.token;
            }
            // Without new data, only a failure that is over is worth reporting.
            if ((home.data || failed) && !stopped) onResult();
            failed = false;
        } catch (error) {
            failed = true;
            onResult(error);
        }
        active = undefined;
        if (!stopped) timer = setTimeout(save, Math.max(pauseMs, PAUSE_FACTOR * (performance.now() - start)));
    }

    /**
     * Checks now. Resolves when everything changed before the call is saved; failures go to onResult.
     * @returns {Promise<void>}
     */
    function save() {
        if (stopped) return Promise.resolve();
        if (!active) return active = run();
        // The active check may have read the home folder before the latest change.
        return queued ??= active.then(() => {
            queued = undefined;
            return save();
        });
    }

    timer = setTimeout(save, pauseMs);
    return {
        save,
        /** Resolves when nothing is being saved any more. */
        async stop() {
            stopped = true;
            clearTimeout(timer);
            await active;
        },
    };
}
