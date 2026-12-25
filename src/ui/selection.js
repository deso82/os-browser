// Selecting text in the terminal: xterm.js only does it with a mouse. On touch screens, a long
// press selects a word, and moving the finger on extends the selection. After any selection a
// button to copy it appears, as the top bar with its Copy button is usually closed.

const LONG_PRESS_MS = 450;
const MOVE_PX = 8;
const BETWEEN_WORDS = /^[\s"'`<>()[\]{}|]?$/;

/** @typedef {import("@xterm/xterm").Terminal} Terminal */

/**
 * The word at a position, which counts the cells from the start of the buffer. A long address
 * goes on over wrapped lines.
 * @param {import("@xterm/xterm").IBuffer} buffer
 * @param {number} cols
 * @param {number} position
 * @returns {{start: number, end: number}} without the end
 */
export function wordAt(buffer, cols, position) {
    const inWord = (/** @type {number} */ at) => {
        const cell = buffer.getLine(Math.floor(at / cols))?.getCell(at % cols);
        // The second half of a wide character is an empty cell without a width.
        return !!cell && (cell.getWidth() === 0 || !BETWEEN_WORDS.test(cell.getChars()));
    };
    /** Whether the cell continues the text of the one before. */
    const joined = (/** @type {number} */ at) => at % cols > 0 || !!buffer.getLine(at / cols)?.isWrapped;
    let start = position;
    let end = position + 1;
    if (inWord(position)) {
        while (joined(start) && inWord(start - 1)) start--;
        while (joined(end) && inWord(end)) end++;
    }
    return { start, end };
}

/**
 * @param {object} options
 * @param {Terminal} options.terminal
 * @param {HTMLElement} options.element contains the terminal
 * @param {HTMLElement} options.button copies the selection
 * @param {(text: Promise<string>) => void} options.copy
 */
export function enableSelection({ terminal, element, button, copy }) {
    /** @type {"idle" | "pressed" | "selecting"} */
    let state = "idle";
    let start = { x: 0, y: 0 };
    let word = { start: 0, end: 0 };
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const screen = () => /** @type {HTMLElement} */ (element.querySelector(".xterm-screen")).getBoundingClientRect();

    /** The cell at a point of the page, or the nearest one. @param {{x: number, y: number}} point */
    function positionAt({ x, y }) {
        const { cols, rows, buffer: { active } } = terminal;
        const { left, top, width, height } = screen();
        const clamp = (/** @type {number} */ value, /** @type {number} */ count) =>
            Math.min(Math.max(Math.floor(value), 0), count - 1);
        return (active.viewportY + clamp((y - top) / height * rows, rows)) * cols + clamp((x - left) / width * cols, cols);
    }
    /** @param {number} from @param {number} to */
    const select = (from, to) => terminal.select(from % terminal.cols, Math.floor(from / terminal.cols), to - from);

    function showButton() {
        const range = terminal.getSelectionPosition();
        button.hidden = !range || !terminal.getSelection().trim() || state === "selecting";
        if (button.hidden || !range) return;
        // Above the selection, or below it if there is no room.
        const { top, height } = screen();
        const line = height / terminal.rows;
        const from = terminal.buffer.active.viewportY;
        const above = top + (range.start.y - from) * line - button.offsetHeight - 6;
        const below = top + (range.end.y - from + 1) * line + 6;
        const last = top + height - button.offsetHeight - 6;
        button.style.top = `${Math.max(top, Math.min(above >= top ? above : below, last))}px`;
    }
    terminal.onSelectionChange(showButton);
    terminal.onScroll(showButton);
    // Keep the focus as it is, or an on-screen keyboard would close. As in clipboard.js.
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => {
        copy(Promise.resolve(terminal.getSelection()));
        terminal.clearSelection();
    });

    /** @param {TouchEvent} event */
    const point = event => ({ x: event.touches[0].clientX, y: event.touches[0].clientY });
    const options = { capture: true, passive: false };
    element.addEventListener("touchstart", event => {
        clearTimeout(timer);
        const selecting = state === "selecting";
        state = "idle";
        if (selecting) showButton();
        if (event.touches.length !== 1) return;
        state = "pressed";
        start = point(event);
        timer = setTimeout(() => {
            state = "selecting";
            word = wordAt(terminal.buffer.active, terminal.cols, positionAt(start));
            select(word.start, word.end);
        }, LONG_PRESS_MS);
    }, options);
    element.addEventListener("touchmove", event => {
        const finger = point(event);
        if (state === "pressed" && Math.hypot(finger.x - start.x, finger.y - start.y) >= MOVE_PX) {
            clearTimeout(timer);
            state = "idle";
        }
        if (state !== "selecting") return;
        // Neither the browser nor xterm.js may scroll.
        event.preventDefault();
        event.stopPropagation();
        const { top, bottom } = screen();
        if (finger.y < top) terminal.scrollLines(-1);
        if (finger.y > bottom) terminal.scrollLines(1);
        const position = positionAt(finger);
        select(Math.min(word.start, position), Math.max(word.end, position + 1));
    }, options);
    for (const type of /** @type {const} */ (["touchend", "touchcancel"])) {
        // xterm.js must see the end too, as it counts the fingers.
        element.addEventListener(type, event => {
            clearTimeout(timer);
            const selecting = state === "selecting";
            state = "idle";
            if (!selecting) return;
            // The click that follows would remove the selection.
            if (event.cancelable) event.preventDefault();
            showButton();
        }, options);
    }
    // Android asks for its own menu at a long press.
    element.addEventListener("contextmenu", event => {
        if (state === "idle") return;
        event.preventDefault();
        event.stopPropagation();
    }, { capture: true });
}
