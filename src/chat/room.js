// A room where people who have the same code meet. Trystero finds them through
// public Nostr relays; messages and files then go directly between browsers (WebRTC).

import { joinRoom } from "../../vendor/trystero/trystero.mjs";

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_TEXT = 4000;
const MAX_NAME = 32;
// Without characters that are easily confused.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** A code that cannot be guessed. */
export function newRoomCode() {
    const random = crypto.getRandomValues(new Uint8Array(12));
    const text = Array.from(random, value => ALPHABET[value % ALPHABET.length]).join("");
    return text.match(/.{4}/g)?.join("-") ?? text;
}

/** @param {string} hash of a page address, for example "#room=abcd-efgh-jkmn" */
export function roomFromHash(hash) {
    const code = new URLSearchParams(hash.slice(1)).get("room") ?? "";
    return /^[\w-]{8,64}$/.test(code) ? code : "";
}

/**
 * Text from other people, made safe to show on one line or in a bubble.
 * @param {unknown} value
 * @param {number} limit
 */
export function clean(value, limit) {
    if (typeof value !== "string") return "";
    // Control characters and those that change the writing direction can disguise text.
    return value.replace(/[^\P{C}\n]/gu, "").trim().slice(0, limit);
}

/** @param {unknown} name */
export const cleanName = name => clean(name, MAX_NAME).replace(/\s+/g, " ") || "?";

/** @param {unknown} name a file name without folders */
export const cleanFileName = name => clean(name, 120).replace(/[/\\\n]/g, "_").replace(/^\.+/, "") || "file";

/**
 * Tests use a relay on this computer. No other address can be set from outside.
 * @param {string} search the query of the page address
 */
export function localRelay(search) {
    const url = new URLSearchParams(search).get("relay") ?? "";
    return /^ws:\/\/localhost:\d+$/.test(url) ? url : "";
}

/**
 * @typedef {object} Events
 * @property {(names: string[]) => void} people who else is here
 * @property {(name: string, text: string) => void} text
 * @property {(name: string, file: string, data: Uint8Array) => void} file
 */

/**
 * @param {object} options
 * @param {string} options.code
 * @param {string} options.name
 * @param {string} [options.relay]
 * @param {Events} options.events
 */
export function enterRoom({ code, name, relay, events }) {
    // The password encrypts what the relays see.
    const config = { appId: "os-browser", password: code, ...relay ? { relayConfig: { urls: [relay] } } : {} };
    const room = joinRoom(config, code);
    /** @type {import("trystero").MessageAction<string>} */
    const hello = room.makeAction("name");
    /** @type {import("trystero").MessageAction<string>} */
    const text = room.makeAction("text");
    const file = room.makeAction("file");

    /** @type {Map<string, string>} names by peer */
    const names = new Map();
    const nameOf = (/** @type {string} */ id) => names.get(id) ?? "?";
    const update = () => events.people([...names.values()]);

    room.onPeerJoin(({ peerId }) => void hello.send(name, { target: peerId }));
    room.onPeerLeave(({ peerId }) => {
        if (names.delete(peerId)) update();
    });
    hello.onMessage((value, { peerId }) => {
        names.set(peerId, cleanName(value));
        update();
    });
    text.onMessage((value, { peerId }) => {
        const message = clean(value, MAX_TEXT);
        if (message) events.text(nameOf(peerId), message);
    });
    file.onReceive(({ byteLength }) => byteLength <= MAX_FILE_BYTES);
    file.onMessage((data, { peerId, metadata }) => {
        const fileName = /** @type {{name?: unknown}} */ (metadata)?.name;
        events.file(nameOf(peerId), cleanFileName(fileName), new Uint8Array(/** @type {ArrayBuffer} */ (data)));
    });

    return {
        /** @param {string} message */
        sendText: message => text.send(message),
        /** @param {File} chosen */
        sendFile: async chosen => file.send(new Uint8Array(await chosen.arrayBuffer()), { metadata: { name: chosen.name } }),
        leave: () => room.leave(),
    };
}
