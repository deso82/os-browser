import { exportHome } from "../storage/autosave.js";

/** @param {string} id */
const element = id => /** @type {HTMLElement} */ (document.getElementById(id));

const TRANSFER_TIMEOUT_MS = 10 * 60_000;

/** @param {number} bytes */
export function formatSize(bytes) {
    if (bytes < 1000) return `${bytes} B`;
    let value = bytes;
    for (const unit of ["kB", "MB", "GB"]) {
        value /= 1000;
        if (value < 999.5 || unit === "GB") return `${value.toFixed(value < 9.95 ? 1 : 0)} ${unit}`;
    }
    return "";
}

/** @param {Uint8Array} data @param {string} name */
export function download(data, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([/** @type {Uint8Array<ArrayBuffer>} */ (data)]));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** @param {boolean} multiple @returns {Promise<File[]>} */
export function chooseFiles(multiple) {
    return new Promise(resolve => {
        const input = document.createElement("input");
        input.type = "file";
        input.multiple = multiple;
        input.addEventListener("change", () => resolve(Array.from(input.files ?? [])));
        input.addEventListener("cancel", () => resolve([]));
        input.click();
    });
}

/**
 * The dialog for moving files in and out of the guest's home folder.
 * @param {object} options
 * @param {import("../vm/emulator.js").Guest} options.guest
 * @param {(data: Uint8Array) => Promise<void>} options.importBackup replaces the home folder
 * @param {() => Promise<void>} options.erase deletes all stored data and reloads
 * @param {() => Promise<void>} options.changeEdition asks again what to start
 * @param {() => void} options.onClose
 */
export function createFiles({ guest, importBackup, erase, changeEdition, onClose }) {
    const dialog = /** @type {HTMLDialogElement} */ (element("files"));
    const list = element("files-list");
    const message = element("files-message");
    const buttons = () => /** @type {NodeListOf<HTMLButtonElement>} */ (
        dialog.querySelectorAll("button:not(#files-close)"));
    /** @type {string[]} below the home folder */
    let folder = [];
    let running = false;

    /**
     * Runs one action at a time and shows how it went.
     * @param {string} busy
     * @param {() => Promise<string | void>} action
     */
    async function run(busy, action) {
        if (running) return;
        running = true;
        message.textContent = busy;
        buttons().forEach(button => button.disabled = true);
        let result;
        try {
            result = await action();
        } catch (error) {
            console.warn(error);
            result = `Failed: ${error instanceof Error ? error.message : error}`;
        }
        running = false;
        message.textContent = result ?? "";
        buttons().forEach(button => button.disabled = false);
    }

    /** @param {string} text @param {string} detail @param {() => void} action */
    function addRow(text, detail, action) {
        const button = document.createElement("button");
        button.type = "button";
        const name = document.createElement("span");
        name.textContent = text;
        const size = document.createElement("small");
        size.textContent = detail;
        button.append(name, size);
        button.addEventListener("click", action);
        const item = document.createElement("li");
        item.append(button);
        list.append(item);
    }

    /** @param {string[]} next */
    async function show(next) {
        /** @type {{name: string, folder: boolean, size: number}[]} */
        const entries = await guest.request("list_folder", { path: next.join("/") });
        folder = next;
        element("files-path").textContent = ["~", ...folder].join("/");
        list.replaceChildren();
        if (folder.length) addRow("../", "", () => open(folder.slice(0, -1)));
        for (const entry of entries) {
            if (entry.folder) addRow(`${entry.name}/`, "", () => open([...folder, entry.name]));
            else addRow(entry.name, formatSize(entry.size), () => fetchFile(entry.name));
        }
    }

    /** @param {string[]} next */
    const open = next => run("Loading…", () => show(next));

    /** @param {string} name */
    const fetchFile = name => run(`Downloading ${name}…`, async () => {
        const path = await guest.request("prepare_download", { path: [...folder, name].join("/") }, TRANSFER_TIMEOUT_MS);
        download(await guest.readFile(path), name);
    });

    /** @param {File[]} files */
    const upload = files => run("Uploading…", async () => {
        const names = [];
        for (const file of files) {
            const path = await guest.writeFile(new Uint8Array(await file.arrayBuffer()));
            names.push(await guest.request("receive", { path, folder: folder.join("/"), name: file.name }));
        }
        await show(folder);
        return names.length ? `Uploaded ${names.join(", ")}` : "";
    });

    element("files-upload").addEventListener("click", async () => upload(await chooseFiles(true)));
    element("files-close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", onClose);

    element("backup-export").addEventListener("click", () => run("Exporting…", async () => {
        const { data } = await exportHome(guest);
        if (data) download(data, `os-browser-${new Date().toISOString().slice(0, 10)}.tar.zst`);
    }));
    element("backup-import").addEventListener("click", async () => {
        const [file] = await chooseFiles(false);
        if (!file || !confirm("Replace everything in your home folder with this backup?")) return;
        await run("Importing…", async () => {
            await importBackup(new Uint8Array(await file.arrayBuffer()));
            await show([]);
            return "Backup imported.";
        });
    });
    element("erase").addEventListener("click", () => {
        if (!confirm("Delete your home folder and all downloaded data from this browser?")) return;
        run("Erasing…", erase);
    });
    element("edition").addEventListener("click", () => {
        if (confirm("This restarts Debian and closes all programs. Continue?")) run("Saving…", changeEdition);
    });

    return {
        open() {
            dialog.showModal();
            // Closed and opened again during an action: that one goes on.
            if (running) return;
            open(folder).then(() => {
                // The folder may be gone.
                if (message.textContent && folder.length) open([]);
            });
        },
    };
}
