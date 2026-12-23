// Stand-ins for the public servers in tests.
// On /wisp/ it is a Wisp relay that connects every stream to this server, never elsewhere.
// Otherwise it is a minimal Nostr relay: forwards events to matching subscriptions. Stores nothing
// but the last events, and checks no signatures. Public relays do the job for real visitors.
import { createServer } from "node:http";
import { connect } from "node:net";
import { WebSocketServer } from "ws";

const port = Number(process.env.RELAY_PORT) || 8081;
const KEPT_EVENTS = 200;
/** @type {any[]} */
const events = [];

const matches = (event, filter) => (!filter.kinds || filter.kinds.includes(event.kind))
    && (!filter.since || event.created_at >= filter.since)
    && Object.entries(filter).every(([key, values]) => !key.startsWith("#")
        || event.tags.some(([name, value]) => name === key.slice(1) && values.includes(value)));

// Answers plain requests, so Playwright can tell that the relay is up.
const server = createServer((request, response) => response.end("relay"));
const sockets = new WebSocketServer({ server });
/** @param {import("ws").WebSocket} socket */
function wisp(socket) {
    const streams = new Map();
    /** @param {number} type @param {number} id @param {Uint8Array} payload */
    const send = (type, id, payload) => {
        const header = Buffer.alloc(5);
        header.writeUInt8(type);
        header.writeUInt32LE(id, 1);
        socket.send(Buffer.concat([header, payload]));
    };
    /** How many packets the client may send before it hears from us again. */
    const window = Buffer.from([0, 1, 0, 0]);
    send(3, 0, window);
    socket.on("message", (/** @type {Buffer} */ frame) => {
        const type = frame[0];
        const id = frame.readUInt32LE(1);
        if (type === 1) {
            const stream = connect(port, "127.0.0.1");
            streams.set(id, stream);
            stream.on("data", data => send(2, id, data));
            stream.on("close", () => streams.delete(id) && socket.readyState === 1 && send(4, id, Buffer.from([2])));
            stream.on("error", () => {});
        } else if (type === 2) {
            streams.get(id)?.write(frame.subarray(5));
            send(3, id, window);
        } else if (type === 4) {
            streams.get(id)?.destroy();
            streams.delete(id);
        }
    });
    socket.on("close", () => streams.forEach(stream => stream.destroy()));
}

sockets.on("connection", (socket, request) => {
    if (request.url === "/wisp/") return wisp(socket);
    socket.subscriptions = new Map();
    socket.on("message", data => {
        const [type, ...rest] = JSON.parse(String(data));
        if (type === "REQ") {
            const [id, ...filters] = rest;
            socket.subscriptions.set(id, filters);
            for (const event of events) {
                if (filters.some(filter => matches(event, filter))) socket.send(JSON.stringify(["EVENT", id, event]));
            }
            socket.send(JSON.stringify(["EOSE", id]));
        } else if (type === "CLOSE") {
            socket.subscriptions.delete(rest[0]);
        } else if (type === "EVENT") {
            const [event] = rest;
            events.push(event);
            if (events.length > KEPT_EVENTS) events.shift();
            socket.send(JSON.stringify(["OK", event.id, true, ""]));
            for (const other of sockets.clients) {
                for (const [id, filters] of other.subscriptions) {
                    if (filters.some(filter => matches(event, filter))) other.send(JSON.stringify(["EVENT", id, event]));
                }
            }
        }
    });
});
server.listen(port, () => console.log(`Test relay on ws://localhost:${port}`));
