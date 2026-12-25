// Keeps the connection to the network relay. The emulator waits 10 seconds after a loss and drops what
// Debian sends meanwhile. Phones end the connection whenever the user looks at another page.

const RETRY_MS = 1_000;
const MAX_RETRY_MS = 10_000;
/** Types of Wisp frames. */
const CONNECT = 1;
const CLOSE = 4;

/**
 * The parts of v86's network adapter that are used here. Not its public API.
 * @typedef {object} Adapter
 * @property {any} wispws the WebSocket
 * @property {Record<string, {close_callback?: () => void}>} connections 0 is the relay itself
 * @property {unknown[]} congested_buffer frames that wait until the relay can take more
 * @property {(frame: Uint8Array) => void} process_incoming_wisp_frame
 */

/**
 * Puts itself in the place of the adapter's WebSocket.
 * @param {Adapter} adapter
 * @param {string} relay
 * @returns {{resume: () => void, stop: () => void}} "resume" is for when the page is looked at again
 */
export function keepRelay(adapter, relay) {
    const address = relay.replace(/^wisp/, "ws");
    /** @type {Uint8Array[]} what to send once there is a connection */
    let waiting = [];
    /** The connections of Debian that are open. @type {Set<number>} */
    const streams = new Set();
    let retry = 0;
    let stopped = false;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    /** @type {WebSocket} */
    let socket;

    /** @param {Uint8Array} frame */
    const track = frame => {
        const id = new DataView(frame.buffer, frame.byteOffset).getUint32(1, true);
        if (frame[0] === CONNECT) streams.add(id);
        if (frame[0] === CLOSE) streams.delete(id);
    };
    function opened() {
        retry = 0;
        for (const frame of waiting) socket.send(/** @type {Uint8Array<ArrayBuffer>} */ (frame));
        waiting = [];
    }
    function lost() {
        adapter.congested_buffer = [];
        // The relay has forgotten these. Programs should notice at once, not after minutes.
        for (const [id, connection] of Object.entries(adapter.connections)) {
            // Those that have not reached the relay yet go on.
            if (id === "0" || waiting.some(frame => frame[0] === CONNECT
                && new DataView(frame.buffer, frame.byteOffset).getUint32(1, true) === Number(id))) continue;
            delete adapter.connections[id];
            streams.delete(Number(id));
            connection.close_callback?.();
        }
        clearTimeout(timer);
        timer = setTimeout(connect, retry);
        retry = Math.min(Math.max(2 * retry, RETRY_MS), MAX_RETRY_MS);
    }
    /** @param {WebSocket} next */
    function use(next) {
        socket = next;
        socket.binaryType = "arraybuffer";
        socket.onopen = opened;
        socket.onclose = lost;
        socket.onmessage = event => {
            const frame = new Uint8Array(event.data);
            track(frame);
            adapter.process_incoming_wisp_frame(frame);
        };
    }
    function connect() {
        clearTimeout(timer);
        if (!stopped) use(new WebSocket(address));
    }
    function drop() {
        socket.onopen = socket.onclose = socket.onmessage = null;
        socket.close();
    }
    function stop() {
        stopped = true;
        clearTimeout(timer);
        drop();
    }

    const first = adapter.wispws;
    adapter.wispws = {
        /** @param {Uint8Array} frame */
        send(frame) {
            track(frame);
            if (socket.readyState === WebSocket.OPEN) socket.send(/** @type {Uint8Array<ArrayBuffer>} */ (frame));
            else waiting.push(frame);
        },
        close: stop,
    };
    use(first);
    if (first.readyState > WebSocket.OPEN) lost();

    return {
        resume() {
            if (stopped || socket.readyState === WebSocket.CONNECTING) return;
            // It may look open but be dead, which would only show at the next use. Without
            // connections of Debian, a new one costs nothing.
            if (socket.readyState === WebSocket.OPEN && streams.size) return;
            drop();
            connect();
        },
        stop,
    };
}
