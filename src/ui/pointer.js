// Turns touches into the mouse events that v86 listens for.
//
//   tap: click    long press: right click    drag: drag    two fingers: scroll
//
// On the trackpad, a finger moves the pointer from where it is, and taps click there.
//   tap, then tap and move: drag

const LONG_PRESS_MS = 550;
const MOVE_PX = 8;
const SCROLL_PX = 30;
/** The guest needs to see the pointer arrive before the button goes down. */
const STEP_MS = 40;
/** How much farther than the finger the pointer of the trackpad goes. */
const TRACKPAD_SPEED = 1.5;
/** A touch this soon after a tap drags. */
const TAP_AGAIN_MS = 300;

/** @typedef {{x: number, y: number}} Point */

/**
 * @typedef {object} Mouse
 * @property {(point: Point) => void} move
 * @property {(button: number, down: boolean, point: Point) => void} button 0: left, 2: right
 * @property {(up: boolean, point: Point) => void} wheel
 */

/** @param {Mouse} mouse */
export function createGestures(mouse) {
    /** @type {"idle" | "pressed" | "dragging" | "scrolling" | "done"} */
    let state = "idle";
    /** @type {Point} */
    let start = { x: 0, y: 0 };
    let last = start;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;

    /** @param {number} button @param {Point} point */
    function click(button, point) {
        setTimeout(() => mouse.button(button, true, point), STEP_MS);
        setTimeout(() => mouse.button(button, false, point), 2 * STEP_MS);
    }

    return {
        /** @param {Point[]} points all fingers on the screen */
        start(points) {
            clearTimeout(timer);
            if (points.length === 1) {
                state = "pressed";
                start = last = points[0];
                mouse.move(start);
                timer = setTimeout(() => {
                    state = "done";
                    click(2, start);
                }, LONG_PRESS_MS);
            } else {
                if (state === "dragging") mouse.button(0, false, last);
                state = "scrolling";
                last = points[0];
            }
        },
        /** @param {Point[]} points */
        move(points) {
            const point = points[0];
            if (state === "scrolling") {
                const distance = point.y - last.y;
                if (Math.abs(distance) < SCROLL_PX) return;
                mouse.wheel(distance > 0, point);
                last = point;
            } else if (state === "pressed") {
                if (Math.hypot(point.x - start.x, point.y - start.y) < MOVE_PX) return;
                clearTimeout(timer);
                state = "dragging";
                mouse.button(0, true, start);
                last = point;
            } else if (state === "dragging") {
                last = point;
                mouse.move(point);
            }
        },
        /** @param {number} remaining fingers still on the screen */
        end(remaining) {
            clearTimeout(timer);
            if (state === "pressed") click(0, start);
            if (state === "dragging") mouse.button(0, false, last);
            state = remaining ? "done" : "idle";
        },
    };
}

/**
 * @param {Mouse} mouse
 * @param {() => {left: number, top: number, width: number, height: number}} bounds of the screen
 */
export function createTrackpad(mouse, bounds) {
    /** @type {"idle" | "pressed" | "armed" | "moving" | "dragging" | "scrolling" | "done"} */
    let state = "idle";
    /** @type {Point} */
    let start = { x: 0, y: 0 };
    let last = start;
    /** The pointer, as parts of the screen, which changes its size. */
    let cursor = { x: 0.5, y: 0.5 };
    let tapped = -Infinity;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;

    const at = () => {
        const { left, top, width, height } = bounds();
        return { x: left + cursor.x * width, y: top + cursor.y * height };
    };
    /** @param {number} button */
    function click(button) {
        const point = at();
        setTimeout(() => mouse.button(button, true, point), STEP_MS);
        setTimeout(() => mouse.button(button, false, point), 2 * STEP_MS);
    }
    /** @param {Point} finger */
    function follow(finger) {
        const { width, height } = bounds();
        const clamp = (/** @type {number} */ value) => Math.min(Math.max(value, 0), 0.999);
        cursor = {
            x: clamp(cursor.x + (finger.x - last.x) * TRACKPAD_SPEED / width),
            y: clamp(cursor.y + (finger.y - last.y) * TRACKPAD_SPEED / height),
        };
        last = finger;
        mouse.move(at());
    }

    return {
        /** Follows a pointer that was moved by other means. @param {Point} point */
        place(point) {
            const { left, top, width, height } = bounds();
            cursor = { x: (point.x - left) / width, y: (point.y - top) / height };
        },
        /** The buttons below the trackpad. @param {number} button @param {boolean} down */
        press: (button, down) => mouse.button(button, down, at()),
        /** @param {Point[]} points */
        start(points) {
            clearTimeout(timer);
            if (points.length > 1) {
                if (state === "dragging") mouse.button(0, false, at());
                state = "scrolling";
                last = points[0];
                return;
            }
            start = last = points[0];
            state = Date.now() - tapped < TAP_AGAIN_MS ? "armed" : "pressed";
            mouse.move(at());
            if (state === "pressed") {
                timer = setTimeout(() => {
                    state = "done";
                    click(2);
                }, LONG_PRESS_MS);
            }
        },
        /** @param {Point[]} points */
        move(points) {
            const finger = points[0];
            if (state === "scrolling") {
                const distance = finger.y - last.y;
                if (Math.abs(distance) < SCROLL_PX) return;
                mouse.wheel(distance > 0, at());
                last = finger;
                return;
            }
            if (state === "pressed" || state === "armed") {
                if (Math.hypot(finger.x - start.x, finger.y - start.y) < MOVE_PX) return;
                clearTimeout(timer);
                if (state === "armed") mouse.button(0, true, at());
                state = state === "armed" ? "dragging" : "moving";
            }
            if (state === "moving" || state === "dragging") follow(finger);
        },
        /** @param {number} remaining */
        end(remaining) {
            clearTimeout(timer);
            if (state === "pressed" || state === "armed") click(0);
            tapped = state === "pressed" ? Date.now() : -Infinity;
            if (state === "dragging") mouse.button(0, false, at());
            state = remaining ? "done" : "idle";
        },
    };
}

/**
 * @param {HTMLElement} element the screen of the guest
 * @param {HTMLElement} pad the surface of the trackpad
 * @param {HTMLElement[]} buttons left and right
 */
export function enableTouch(element, pad, buttons) {
    /** @param {string} type @param {Point} point @param {number} [button] */
    function send(type, point, button = 0) {
        const event = new MouseEvent(type, {
            clientX: point.x, clientY: point.y, button, bubbles: true, cancelable: true,
        });
        // v86 reads this old property, and browsers disagree on it for synthetic events.
        Object.defineProperty(event, "which", { value: button + 1 });
        element.dispatchEvent(event);
    }
    const mouse = /** @type {Mouse} */ ({
        move: point => send("mousemove", point),
        button: (button, down, point) => send(down ? "mousedown" : "mouseup", point, button),
        wheel(up, point) {
            const event = new WheelEvent("wheel", { clientX: point.x, clientY: point.y, bubbles: true, cancelable: true });
            Object.defineProperty(event, "wheelDelta", { value: up ? 120 : -120 });
            element.dispatchEvent(event);
        },
    });
    const trackpad = createTrackpad(mouse, () => element.getBoundingClientRect());
    const direct = createGestures({
        ...mouse,
        move(point) {
            trackpad.place(point);
            mouse.move(point);
        },
    });
    /** @param {TouchEvent} event */
    const points = event => Array.from(event.targetTouches, touch => ({ x: touch.clientX, y: touch.clientY }));
    /** @param {(event: TouchEvent) => void} handler */
    const handle = handler => (/** @type {TouchEvent} */ event) => {
        // Neither the browser (scrolling, own mouse events) nor v86 (moves only) may act on touches.
        event.preventDefault();
        event.stopPropagation();
        handler(event);
    };
    const options = { passive: false };
    for (const [target, gestures] of /** @type {const} */ ([[element, direct], [pad, trackpad]])) {
        target.addEventListener("touchstart", handle(event => gestures.start(points(event))), options);
        target.addEventListener("touchmove", handle(event => gestures.move(points(event))), options);
        for (const type of /** @type {const} */ (["touchend", "touchcancel"])) {
            target.addEventListener(type, handle(event => gestures.end(event.targetTouches.length)), options);
        }
    }
    // Held down while another finger moves on the trackpad, they drag.
    buttons.forEach((target, index) => {
        const button = index * 2;
        target.addEventListener("touchstart", handle(() => trackpad.press(button, true)), options);
        target.addEventListener("touchmove", handle(() => {}), options);
        for (const type of /** @type {const} */ (["touchend", "touchcancel"])) {
            target.addEventListener(type, handle(() => trackpad.press(button, false)), options);
        }
    });
}
