// The top and bottom bars start out of the way. A small arrow opens and closes each one.

const KEY = "os-browser-bars";

/** @param {string} id */
const element = id => /** @type {HTMLElement} */ (document.getElementById(id));

/** @returns {Record<string, boolean>} which bars the user has left open */
function stored() {
    try {
        return Object(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
    } catch {
        return {}; // Damaged, or no storage allowed.
    }
}

/** @returns {{openTop: () => void}} to show a problem, which must be seen */
export function createBars() {
    const open = stored();
    /**
     * @param {"top" | "bottom"} side
     * @param {string} bar
     */
    function connect(side, bar) {
        const handle = element(`${bar}-handle`);
        const name = `${side} bar`;
        /** @param {boolean} value */
        const show = value => {
            element(bar).classList.toggle("closed", !value);
            handle.textContent = (side === "top") === value ? "▲" : "▼";
            handle.setAttribute("aria-label", `${value ? "Hide" : "Show"} the ${name}`);
            handle.setAttribute("aria-expanded", String(value));
        };
        // Keep the focus where it is, or the on-screen keyboard closes.
        handle.addEventListener("pointerdown", event => event.preventDefault());
        handle.addEventListener("click", () => {
            const value = element(bar).classList.contains("closed");
            show(value);
            // Not left on the arrow: the desktop only takes keys when no button has the focus.
            if (document.activeElement === handle) handle.blur();
            try {
                localStorage.setItem(KEY, JSON.stringify({ ...stored(), [side]: value }));
            } catch {
                // Closed again next time.
            }
        });
        show(open[side] === true);
        return show;
    }
    const top = connect("top", "bar");
    connect("bottom", "keys");
    return { openTop: () => top(true) };
}
