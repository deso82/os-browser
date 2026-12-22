/** Settings of the M0 test guest. Paths are relative to the site root. */
export const GUEST = {
    memoryMB: 128,
    wasm: "vendor/v86/v86.wasm",
    wasmFallback: "vendor/v86/v86-fallback.wasm",
    bios: "vendor/bios/seabios.bin",
    kernel: "guest/bzimage",
};

/**
 * Kernel command line, including the terminal size read by the guest's /init.
 * @param {number} cols
 * @param {number} rows
 */
export function kernelCmdline(cols, rows) {
    return `console=ttyS0 quiet osb.cols=${Math.trunc(cols)} osb.rows=${Math.trunc(rows)}`;
}
