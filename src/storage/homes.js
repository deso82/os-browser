// Archives of the guest's home folder, in IndexedDB. A transaction is stored
// completely or not at all, so a crash cannot leave a half-written archive.

// All sites of one GitHub account share an origin, hence the specific name.
const NAME = "os-browser";
const STORE = "homes";

/** @typedef {{data: ArrayBuffer, savedAt: number}} Home */
/** @typedef {import("../config.js").Edition} Edition */

/** @returns {Promise<IDBDatabase>} */
function open() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

/**
 * Runs one transaction.
 * @template T
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T> | void} action
 * @returns {Promise<T | undefined>}
 */
async function transact(mode, action) {
    const db = await open();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, mode);
            const request = action(transaction.objectStore(STORE));
            transaction.oncomplete = () => resolve(request?.result);
            transaction.onabort = () => reject(transaction.error);
        });
    } finally {
        db.close();
    }
}

/**
 * Children have a home folder of their own; the other editions share one.
 * @param {string} name @param {Edition} edition
 */
const key = (name, edition) => edition === "kids" ? `kids-${name}` : name;

/** @param {Edition} edition @returns {Promise<Home[]>} the newest archive and the one before it, as far as they exist */
export async function loadHomes(edition) {
    const homes = [
        await transact("readonly", store => store.get(key("current", edition))),
        await transact("readonly", store => store.get(key("previous", edition))),
    ];
    return homes.filter(home => home);
}

/** @param {Uint8Array} data @param {Edition} edition */
export async function saveHome(data, edition) {
    await transact("readwrite", store => {
        const current = store.get(key("current", edition));
        current.onsuccess = () => {
            if (current.result) store.put(current.result, key("previous", edition));
            store.put({ data: data.slice().buffer, savedAt: Date.now() }, key("current", edition));
        };
    });
}

/** Of all editions. */
export async function eraseHomes() {
    await transact("readwrite", store => store.clear());
}

/**
 * Only one tab may save, or tabs would overwrite each other's files. The tab
 * keeps this right until it is closed.
 * @returns {Promise<boolean>} whether this tab may save
 */
export function claimSaving() {
    if (!navigator.locks) return Promise.resolve(true);
    return new Promise(resolve => {
        // On a reload, the old page may need a moment to let go.
        navigator.locks.request("os-browser-home", { signal: AbortSignal.timeout(1500) }, () => {
            resolve(true);
            return new Promise(() => {});
        }).catch(() => resolve(false));
    });
}
