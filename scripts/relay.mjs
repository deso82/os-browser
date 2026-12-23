// A minimal Nostr relay for tests: forwards events to matching subscriptions. Stores nothing
// but the last events, and checks no signatures. Public relays do the job for real visitors.
import { createServer } from "node:http";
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
sockets.on("connection", socket => {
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
