import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { parseMode } from "../../src/ui/mode.js";
import { createGestures, createTrackpad } from "../../src/ui/pointer.js";
import { guestSize, layoutFor } from "../../src/ui/screen.js";
import { createPacer, difference, KEY_INTERVAL_MS, released } from "../../src/ui/typing.js";

test("the guest's screen has the shape of the page, within limits", () => {
    assert.deepEqual(guestSize(1024, 700), { width: 1024, height: 700 });
    const phone = guestSize(390, 650);
    assert.deepEqual(phone, { width: 480, height: 800 });
    const large = guestSize(3840, 2000);
    assert.ok(large.width * large.height <= 1_000_000);
    assert.ok(Math.abs(large.width / large.height - 1.92) < 0.02);
    for (const [w, h] of [[391, 653], [1919, 1079], [2000, 100]]) assert.equal(guestSize(w, h).width % 8, 0);
});

test("keyboard layouts follow the language", () => {
    assert.deepEqual(["it-IT", "de", "en-GB", "en-US", "ja"].map(layoutFor), ["it", "de", "gb", "us", "us"]);
});

test("only known modes are accepted", () => {
    assert.deepEqual(["terminal", "desktop", "x", "", null].map(parseMode), ["terminal", "desktop", null, null, null]);
});

test("changes of a text become key presses", () => {
    assert.equal(difference("  ab", "  abc"), "c");
    assert.equal(difference("  ab", "  a"), "\b");
    assert.equal(difference("  teh", "  the "), "\b\bhe ");
    assert.equal(difference("a", "a"), "");
    assert.deepEqual(released([0x1d]), [0x9d]);
    assert.deepEqual(released([0xe0, 0x4b]), [0xe0, 0xcb]);
});

test("touches become clicks, drags and scrolling", t => {
    mock.timers.enable({ apis: ["setTimeout"] });
    t.after(() => mock.timers.reset());
    let log = [];
    const at = (x, y) => [{ x, y }];
    const gestures = createGestures({
        move: ({ x, y }) => log.push(`move ${x},${y}`),
        button: (button, down, { x, y }) => log.push(`${button} ${down ? "down" : "up"} ${x},${y}`),
        wheel: up => log.push(up ? "up" : "down"),
    });
    const run = action => {
        log = [];
        action();
        for (let i = 0; i < 100; i++) mock.timers.tick(10); // Timers start other timers.
        return log;
    };
    assert.deepEqual(run(() => {
        gestures.start(at(5, 5));
        gestures.move(at(7, 6)); // Fingers are never quite still.
        gestures.end(0);
    }), ["move 5,5", "0 down 5,5", "0 up 5,5"]);
    assert.deepEqual(run(() => {
        gestures.start(at(5, 5));
        gestures.move(at(50, 5));
        gestures.move(at(60, 5));
        gestures.end(0);
    }), ["move 5,5", "0 down 5,5", "move 60,5", "0 up 60,5"]);
    assert.deepEqual(run(() => gestures.start(at(5, 5))), ["move 5,5", "2 down 5,5", "2 up 5,5"]);
    gestures.end(0);
    assert.deepEqual(run(() => {
        gestures.start(at(5, 100));
        gestures.start([...at(5, 100), ...at(50, 100)]);
        gestures.move([...at(5, 60), ...at(50, 60)]);
        gestures.move([...at(5, 95), ...at(50, 95)]);
        gestures.end(1);
        gestures.move(at(5, 300));
        gestures.end(0);
    }), ["move 5,100", "down", "up"]);
});

test("keys that arrive at once are sent one after the other", t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const sent = [];
    const pace = createPacer();
    for (const key of "abc") pace(() => sent.push(key));
    assert.deepEqual(sent, ["a"]);
    t.mock.timers.tick(KEY_INTERVAL_MS);
    assert.deepEqual(sent, ["a", "b"]);
    t.mock.timers.tick(KEY_INTERVAL_MS);
    t.mock.timers.tick(KEY_INTERVAL_MS);
    pace(() => sent.push("d"));
    assert.deepEqual(sent, ["a", "b", "c", "d"]);
});

test("as a trackpad, a finger moves the pointer and taps click where it is", () => {
    mock.timers.enable({ apis: ["setTimeout", "Date"] });
    /** @type {string[]} */
    const log = [];
    const trackpad = createTrackpad({
        move: ({ x, y }) => log.push(`move ${x},${y}`),
        button: (button, down, { x, y }) => log.push(`${down ? "down" : "up"}${button} ${x},${y}`),
        wheel: up => log.push(up ? "wheel up" : "wheel down"),
    }, () => ({ left: 0, top: 0, width: 300, height: 300 }));
    const tap = () => {
        trackpad.start([{ x: 10, y: 10 }]);
        trackpad.end(0);
        mock.timers.tick(100);
    };

    tap();
    assert.deepEqual(log, ["move 150,150", "down0 150,150", "up0 150,150"]);

    mock.timers.tick(1000);
    log.length = 0;
    trackpad.start([{ x: 10, y: 10 }]);
    trackpad.move([{ x: 30, y: 10 }]);
    trackpad.end(0);
    mock.timers.tick(100);
    assert.deepEqual(log, ["move 150,150", "move 180,150"]);

    // Tap, then tap and move: drag. The pointer stays on the screen.
    tap();
    log.length = 0;
    trackpad.start([{ x: 10, y: 10 }]);
    trackpad.move([{ x: 1010, y: 10 }]);
    trackpad.end(0);
    assert.deepEqual(log, ["move 180,150", "down0 180,150", "move 299.7,150", "up0 299.7,150"]);
    mock.timers.reset();
});

test("the trackpad's buttons press where the pointer is, also after a touch on the screen", () => {
    /** @type {string[]} */
    const log = [];
    const trackpad = createTrackpad({
        move: ({ x, y }) => log.push(`move ${Math.round(x)},${Math.round(y)}`),
        button: (button, down, { x, y }) => log.push(`${down ? "down" : "up"}${button} ${Math.round(x)},${Math.round(y)}`),
        wheel: () => {},
    }, () => ({ left: 0, top: 0, width: 300, height: 300 }));
    trackpad.place({ x: 60, y: 90 });
    trackpad.press(0, true);
    trackpad.start([{ x: 10, y: 10 }]);
    trackpad.move([{ x: 30, y: 10 }]);
    trackpad.end(0);
    trackpad.press(0, false);
    assert.deepEqual(log, ["down0 60,90", "move 60,90", "move 90,90", "up0 90,90"]);
});
