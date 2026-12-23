// On-screen keyboards edit a hidden text field; the changes go to the guest as key presses.

/** Make codes of a PC keyboard. 0xE0 marks an extended key. */
/** @type {Record<string, number[]>} */
export const SCANCODES = {
    Esc: [0x01],
    Tab: [0x0f],
    Ctrl: [0x1d],
    Shift: [0x2a],
    Insert: [0xe0, 0x52],
    C: [0x2e],
    X: [0x2d],
    Left: [0xe0, 0x4b],
    Down: [0xe0, 0x50],
    Up: [0xe0, 0x48],
    Right: [0xe0, 0x4d],
};

/** @param {number[]} code */
export const released = code => [...code.slice(0, -1), code[code.length - 1] | 0x80];

/**
 * The keys that change one text into another: some backspaces, then new characters.
 * Works for autocorrection and composed input too, unlike key events.
 * @param {string} before
 * @param {string} after
 */
export function difference(before, after) {
    let same = 0;
    while (same < before.length && same < after.length && before[same] === after[same]) same++;
    return "\b".repeat(before.length - same) + after.slice(same);
}

/** Characters that Backspace can delete. Without any, browsers do not report the key. */
const FILLER = " ".repeat(50);
const MAX_LENGTH = 500;
/**
 * Linux queues only about ten keystrokes for the desktop, and drops everything when
 * there are more. A word from an on-screen keyboard arrives at once, so keys are spaced out.
 */
export const KEY_INTERVAL_MS = 30;

/** Runs actions one at a time: the first at once, the others after a pause each. */
export function createPacer() {
    /** @type {(() => void)[]} */
    const waiting = [];
    let busy = false;
    function next() {
        const action = waiting.shift();
        busy = !!action;
        if (!action) return;
        action();
        setTimeout(next, KEY_INTERVAL_MS);
    }
    /** @param {() => void} action */
    return action => {
        waiting.push(action);
        if (!busy) next();
    };
}

/** @param {{typeText: (text: string) => void, sendCodes: (codes: number[]) => void}} guest */
export function createTyping(guest) {
    const input = document.createElement("textarea");
    input.id = "typing";
    input.setAttribute("aria-label", "Type into the desktop");
    for (const name of ["autocomplete", "autocorrect", "autocapitalize"]) input.setAttribute(name, "off");
    input.spellcheck = false;
    let before = input.value = FILLER;
    /** @type {(() => void) | null} */
    let onCtrlUsed = null;
    const pace = createPacer();
    /** @param {string} text */
    const type = text => {
        for (const character of text) pace(() => guest.typeText(character));
    };

    function reset() {
        before = input.value = FILLER;
        input.setSelectionRange(FILLER.length, FILLER.length);
    }

    input.addEventListener("focus", reset);
    input.addEventListener("input", event => {
        const text = difference(before, input.value);
        before = input.value;
        if (onCtrlUsed && text) {
            pace(() => guest.sendCodes(SCANCODES.Ctrl));
            type(text);
            pace(() => guest.sendCodes(released(SCANCODES.Ctrl)));
            onCtrlUsed();
            onCtrlUsed = null;
        } else {
            type(text);
        }
        const composing = /** @type {InputEvent} */ (event).isComposing;
        if (!composing && (before.length < 10 || before.length > MAX_LENGTH)) reset();
    });

    return {
        input,
        /** @param {(() => void) | null} onUsed holds Ctrl for the next character, or releases it */
        holdCtrl: onUsed => onCtrlUsed = onUsed,
    };
}
