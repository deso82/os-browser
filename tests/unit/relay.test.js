import assert from "node:assert/strict";
import { test } from "node:test";
import { keepRelay } from "../../src/vm/relay.js";

class FakeSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static all = [];
    readyState = 0;
    sent = [];
    constructor(url) {
        this.url = url;
        FakeSocket.all.push(this);
    }
    send(frame) {
        this.sent.push([frame[0], frame[1]]);
    }
    open() {
        this.readyState = 1;
        this.onopen();
    }
    close() {
        this.readyState = 3;
        this.onclose?.();
    }
}
const frame = (type, id) => Uint8Array.of(type, id, 0, 0, 0, 9);

/** An adapter whose relay is connected, as v86 leaves it. */
function setup(t) {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    globalThis.WebSocket = FakeSocket;
    t.after(() => delete globalThis.WebSocket);
    FakeSocket.all = [];
    const received = [];
    const closed = [];
    const first = new FakeSocket("");
    const adapter = {
        wispws: first,
        connections: { 0: {} },
        congested_buffer: [],
        process_incoming_wisp_frame: data => received.push([data[0], data[1]]),
    };
    const relay = keepRelay(adapter, "wisps://relay.test/");
    first.open();
    const connect = id => {
        adapter.connections[id] = { close_callback: () => closed.push(id) };
        adapter.wispws.send(frame(1, id));
    };
    return { adapter, relay, first, received, closed, connect };
}

test("after a loss, the relay is connected again at once and nothing sent meanwhile is lost", t => {
    const { adapter, first, received, closed, connect } = setup(t);
    connect(1);
    assert.deepEqual(first.sent, [[1, 1]]);
    first.close();
    assert.deepEqual(closed, [1]);
    connect(2);
    adapter.wispws.send(frame(2, 2));
    t.mock.timers.tick(0);
    const second = FakeSocket.all[1];
    assert.equal(second.url, "wss://relay.test/");
    adapter.wispws.send(frame(2, 2));
    assert.deepEqual(second.sent, []);

    // The relay is asleep: the next try comes later, and the waiting connection stays.
    second.close();
    assert.deepEqual(closed, [1]);
    t.mock.timers.tick(999);
    assert.equal(FakeSocket.all.length, 2);
    t.mock.timers.tick(1);
    const third = FakeSocket.all[2];
    third.open();
    assert.deepEqual(third.sent, [[1, 2], [2, 2], [2, 2]]);
    third.onmessage({ data: frame(2, 2).buffer });
    assert.deepEqual(received, [[2, 2]]);
});

test("back on the page, a connection nobody uses is replaced, as it may be dead", t => {
    const { adapter, relay, first, connect } = setup(t);
    connect(1);
    relay.resume();
    assert.equal(FakeSocket.all.length, 1);
    first.onmessage({ data: frame(4, 1).buffer });
    relay.resume();
    assert.equal(FakeSocket.all.length, 2);
    assert.equal(first.readyState, 3);
    relay.resume(); // Already connecting.
    assert.equal(FakeSocket.all.length, 2);

    adapter.wispws.close();
    t.mock.timers.tick(60_000);
    assert.equal(FakeSocket.all.length, 2);
});
