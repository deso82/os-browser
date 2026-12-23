// Host side of image/overlay/usr/local/sbin/osb-agent: JSON lines on ttyS1.

/**
 * @typedef {object} SerialPort
 * @property {(event: "serial1-output-byte", listener: (byte: number) => void) => void} add_listener
 * @property {(port: number, data: Uint8Array) => void} serial_send_bytes
 */

/** @param {SerialPort} emulator */
export function createControl(emulator) {
    /** @type {Map<number, (error?: string, result?: any) => void>} */
    const pending = new Map();
    const encoder = new TextEncoder();
    let lastId = 0;
    let line = "";

    emulator.add_listener("serial1-output-byte", byte => {
        if (byte !== 10) {
            line += String.fromCharCode(byte);
            return;
        }
        const text = line;
        line = "";
        let reply;
        try {
            reply = JSON.parse(text);
        } catch {
            return; // Not from the agent, for example a kernel message.
        }
        pending.get(reply.id)?.(reply.error, reply.result);
    });

    /**
     * Runs a command in the guest. Rejects if it fails or takes too long.
     * @param {string} command
     * @param {object} [args]
     * @param {number} [timeoutMs]
     * @returns {Promise<any>} what the command returned
     */
    return function request(command, args = {}, timeoutMs = 20_000) {
        const id = ++lastId;
        return new Promise((resolve, reject) => {
            /** @param {string} [error] @param {any} [result] */
            const finish = (error, result) => {
                clearTimeout(timer);
                pending.delete(id);
                if (error) reject(new Error(`${command}: ${error}`));
                else resolve(result);
            };
            const timer = setTimeout(() => finish("no answer from the guest"), timeoutMs);
            pending.set(id, finish);
            emulator.serial_send_bytes(1, encoder.encode(JSON.stringify({ id, command, args }) + "\n"));
        });
    };
}

/**
 * Arguments of the agent's "setup" command.
 * @param {{cols: number, rows: number}} size
 */
export function setupArgs({ cols, rows }) {
    const seed = crypto.getRandomValues(new Uint8Array(64));
    return {
        cols,
        rows,
        epoch: Date.now() / 1000,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Etc/UTC",
        seed: Array.from(seed, byte => byte.toString(16).padStart(2, "0")).join(""),
    };
}
