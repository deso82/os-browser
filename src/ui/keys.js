/** Keys that on-screen keyboards lack. `cursor` keys depend on the terminal's cursor key mode. */
export const KEYS = [
    { label: "Esc", text: "\x1b" },
    { label: "Tab", text: "\t" },
    { label: "Ctrl", ctrl: true },
    { label: "←", name: "Left", cursor: "D" },
    { label: "↓", name: "Down", cursor: "B" },
    { label: "↑", name: "Up", cursor: "A" },
    { label: "→", name: "Right", cursor: "C" },
];

/**
 * What a terminal sends for Ctrl plus a character.
 * @param {string} text
 */
export function withCtrl(text) {
    return /^[@-_a-z ]$/.test(text) ? String.fromCharCode(text.toUpperCase().charCodeAt(0) & 0x1f) : text;
}

/**
 * @param {string} letter
 * @param {boolean} applicationMode
 */
export function cursorKey(letter, applicationMode) {
    return (applicationMode ? "\x1bO" : "\x1b[") + letter;
}
