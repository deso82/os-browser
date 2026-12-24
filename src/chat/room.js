// A room where people who have the same code meet. Trystero finds them through
// public Nostr relays; messages and files then go directly between browsers (WebRTC).

import { getRelaySockets, joinRoom } from "../../vendor/trystero/trystero.mjs";

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_TEXT = 4000;
const MAX_NAME = 32;
// Without characters that are easily confused.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

// Public relays come and go and some refuse events, so several are used. Everyone must share
// some of them to meet, so the list is the same for all.
export const RELAYS = [
    "wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net", "wss://relay.snort.social",
    "wss://relay.nostr.net", "wss://nostr.data.haus", "wss://yabu.me", "wss://relay.mostro.network",
    "wss://nostr.azzamo.net", "wss://relay.nostr.com", "wss://relay.minibolt.info", "wss://relay.fundstr.me",
    "wss://soloco.nl",
];
const STATUS_INTERVAL_MS = 2000;

/** A code typed on another device may differ in capitals or spaces. @param {string} code */
export const normalCode = code => code.replace(/\s+/g, "").toLowerCase();

/** A code that cannot be guessed. */
export function newRoomCode() {
    const random = crypto.getRandomValues(new Uint8Array(12));
    const text = Array.from(random, value => ALPHABET[value % ALPHABET.length]).join("");
    return text.match(/.{4}/g)?.join("-") ?? text;
}

/** @param {string} hash of a page address, for example "#room=abcd-efgh-jkmn" */
export function roomFromHash(hash) {
    const code = new URLSearchParams(hash.slice(1)).get("room") ?? "";
    // People may also choose a code of their own, with any characters.
    return /^[^<>\p{C}]{8,64}$/u.test(code) ? normalCode(code) : "";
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
 * @property {(connected: number, total: number) => void} relays how many relays answer
 * @property {(unreachable: boolean) => void} problem someone is there, but cannot be reached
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
    const urls = relay ? [relay] : RELAYS;
    const config = { appId: "os-browser", password: code, relayConfig: { urls } };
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

    const report = () => events.relays(
        Object.values(getRelaySockets()).filter(socket => socket.readyState === 1).length, urls.length);
    report();
    const timer = setInterval(report, STATUS_INTERVAL_MS);
    room.onError(error => {
        console.warn(error.message);
        if (error.code === "peer-connect-failed") events.problem(true);
    });

    room.onPeerJoin(({ peerId }) => {
        events.problem(false);
        void hello.send(name, { target: peerId });
    });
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
        leave() {
            clearInterval(timer);
            return room.leave();
        },
    };
}
