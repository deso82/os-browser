// Turns touches into the mouse events that v86 listens for.
//
//   tap: click    long press: right click    drag: drag    two fingers: scroll

const LONG_PRESS_MS = 550;
const MOVE_PX = 8;
const SCROLL_PX = 30;
/** The guest needs to see the pointer arrive before the button goes down. */
const STEP_MS = 40;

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

/** @param {HTMLElement} element the screen of the guest */
export function enableTouch(element) {
    /** @param {string} type @param {Point} point @param {number} [button] */
    function send(type, point, button = 0) {
        const event = new MouseEvent(type, {
            clientX: point.x, clientY: point.y, button, bubbles: true, cancelable: true,
        });
        // v86 reads this old property, and browsers disagree on it for synthetic events.
        Object.defineProperty(event, "which", { value: button + 1 });
        element.dispatchEvent(event);
    }
    const gestures = createGestures({
        move: point => send("mousemove", point),
        button: (button, down, point) => send(down ? "mousedown" : "mouseup", point, button),
        wheel(up, point) {
            const event = new WheelEvent("wheel", { clientX: point.x, clientY: point.y, bubbles: true, cancelable: true });
            Object.defineProperty(event, "wheelDelta", { value: up ? 120 : -120 });
            element.dispatchEvent(event);
        },
    });
    /** @param {TouchEvent} event */
    const points = event => Array.from(event.touches, touch => ({ x: touch.clientX, y: touch.clientY }));
    /** @param {(event: TouchEvent) => void} handler */
    const handle = handler => (/** @type {TouchEvent} */ event) => {
        // Neither the browser (scrolling, own mouse events) nor v86 (moves only) may act on touches.
        event.preventDefault();
        event.stopPropagation();
        handler(event);
    };
    const options = { passive: false };
    element.addEventListener("touchstart", handle(event => gestures.start(points(event))), options);
    element.addEventListener("touchmove", handle(event => gestures.move(points(event))), options);
    element.addEventListener("touchend", handle(event => gestures.end(event.touches.length)), options);
    element.addEventListener("touchcancel", handle(event => gestures.end(event.touches.length)), options);
}
