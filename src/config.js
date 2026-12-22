/** Settings of the Debian guest. Paths are relative to the site root. */
export const GUEST = {
    memoryMB: 256,
    wasm: "vendor/v86/v86.wasm",
    wasmFallback: "vendor/v86/v86-fallback.wasm",
    bios: "vendor/bios/seabios.bin",
    // Built by image/build.sh. The kernel and initrd are in the file system.
    fsIndex: "debian/fs.json",
    fsFiles: "debian/files/",
};

/** The shell prompt that ends the boot. */
export const PROMPT = "user@os-browser:";

/**
 * Kernel command line, including the terminal size read by /etc/profile.d/os-browser.sh.
 * @param {number} cols
 * @param {number} rows
 */
export function kernelCmdline(cols, rows) {
    return [
        "rw root=host9p init=/bin/systemd console=ttyS0 loglevel=3 8250.nr_uarts=1 systemd.status_unit_format=description",
        // The browser sandbox is the security boundary; these only cost time here.
        "mitigations=off",
        `osb.cols=${Math.trunc(cols)} osb.rows=${Math.trunc(rows)}`,
    ].join(" ");
}
