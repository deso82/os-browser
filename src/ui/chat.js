// The chat window: join a room, then exchange messages and files.

import { cleanName, enterRoom, localRelay, MAX_FILE_BYTES, newRoomCode, normalCode, roomFromHash } from "../chat/room.js";
import { chooseFiles, download, formatSize } from "./files.js";

const NAME_KEY = "os-browser-name";
const MAX_LINES = 200;

/** @param {string} id */
const element = id => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {object} options
 * @param {(name: string, data: Uint8Array) => Promise<string>} options.saveToDebian returns the name used
 * @param {() => void} options.onOpen
 * @param {() => void} options.onClose
 */
export function createChat({ saveToDebian, onOpen, onClose }) {
    const dialog = /** @type {HTMLDialogElement} */ (element("chat"));
    const button = element("chat-button");
    const join = /** @type {HTMLFormElement} */ (element("chat-join"));
    const inside = element("chat-room");
    const nameInput = /** @type {HTMLInputElement} */ (element("chat-name"));
    const codeInput = /** @type {HTMLInputElement} */ (element("chat-code"));
    const textInput = /** @type {HTMLInputElement} */ (element("chat-text"));
    const log = element("chat-log");
    /** @type {ReturnType<typeof enterRoom> | null} */
    let room = null;

    try {
        nameInput.value = localStorage.getItem(NAME_KEY) ?? "";
    } catch { /* Storage may be blocked. */ }

    /** @param {string} who empty for notes of the page itself @param {...(Node | string)} content */
    function addLine(who, ...content) {
        const line = document.createElement("li");
        if (who) {
            const author = document.createElement("b");
            author.textContent = `${who}: `;
            line.append(author);
        }
        line.append(...content);
        log.append(line);
        while (log.childElementCount > MAX_LINES) log.firstElementChild?.remove();
        log.scrollTop = log.scrollHeight;
        if (!dialog.open) button.textContent = "Chat •";
    }

    /** @param {string} label @param {() => void | Promise<void>} action */
    function action(label, action) {
        const item = document.createElement("button");
        item.type = "button";
        item.textContent = label;
        item.addEventListener("click", action);
        return item;
    }

    /** @param {unknown} error */
    function failed(error) {
        console.warn(error);
        addLine("", `Failed: ${error instanceof Error ? error.message : error}`);
    }

    /** @type {import("../chat/room.js").Events} */
    const events = {
        people: names => element("chat-people").textContent = names.join(", ") || "nobody else yet",
        text: (who, text) => addLine(who, text),
        relays(connected, total) {
            element("chat-relays").textContent = connected
                ? `Connected to ${connected} of ${total} relays.`
                : "No relay answers yet. A firewall or the network may block them.";
        },
        problem: unreachable => element("chat-problem").textContent = unreachable
            ? "Someone is in this room, but your networks do not allow a direct connection. Try both devices on the same Wi-Fi, without a VPN."
            : "",
        // Nothing is stored before the user asks for it.
        file: (who, name, data) => addLine(who, `${name} (${formatSize(data.length)}) `,
            action("Download", () => download(data, name)),
            action("Save in Debian", async () => {
                try {
                    addLine("", `Saved in your home folder as ${await saveToDebian(name, data)}`);
                } catch (error) {
                    failed(error);
                }
            })),
    };

    /** @param {boolean} joined */
    function show(joined) {
        join.hidden = joined;
        inside.hidden = !joined;
    }

    join.addEventListener("submit", event => {
        event.preventDefault();
        const name = cleanName(nameInput.value);
        const code = codeInput.value = normalCode(codeInput.value);
        try {
            localStorage.setItem(NAME_KEY, name);
        } catch { /* The name is then asked again next time. */ }
        try {
            room = enterRoom({ code, name, relay: localRelay(location.search), events });
        } catch (error) {
            console.warn(error);
            alert("This browser cannot join a room.");
            return;
        }
        log.replaceChildren();
        events.people([]);
        events.problem(false);
        show(true);
        textInput.focus();
    });

    element("chat-send").addEventListener("submit", async event => {
        event.preventDefault();
        const text = textInput.value.trim();
        if (!text || !room) return;
        textInput.value = "";
        addLine("You", text);
        await room.sendText(text).catch(failed);
    });
    element("chat-file").addEventListener("click", async () => {
        const [file] = await chooseFiles(false);
        if (!file || !room) return;
        if (file.size > MAX_FILE_BYTES) return addLine("", `Files can have up to ${formatSize(MAX_FILE_BYTES)}.`);
        addLine("You", `${file.name} (${formatSize(file.size)})`);
        await room.sendFile(file).catch(failed);
    });
    element("chat-invite").addEventListener("click", async () => {
        const link = new URL(location.pathname, location.href);
        link.hash = `room=${encodeURIComponent(codeInput.value.trim())}`;
        try {
            await navigator.clipboard.writeText(link.href);
            addLine("", "Invite link copied.");
        } catch {
            addLine("", `Invite link: ${link.href}`);
        }
    });
    element("chat-leave").addEventListener("click", () => {
        room?.leave();
        room = null;
        show(false);
    });

    function open() {
        if (!codeInput.value) codeInput.value = newRoomCode();
        button.textContent = "Chat";
        onOpen();
        dialog.showModal();
    }
    dialog.querySelectorAll(".chat-close").forEach(close => close.addEventListener("click", () => dialog.close()));
    dialog.addEventListener("close", onClose);
    button.addEventListener("click", open);

    // An invite link opens the window with its code.
    function invited() {
        const code = roomFromHash(location.hash);
        if (!code) return;
        // The code is a secret: do not leave it in the address.
        history.replaceState(null, "", location.pathname + location.search);
        if (room) return;
        codeInput.value = code;
        if (!dialog.open) open();
    }
    window.addEventListener("hashchange", invited);
    invited();
}
