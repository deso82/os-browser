/** Settings of the Debian guest. Paths are relative to the site root. */
export const GUEST = {
    // A snapshot only fits the memory size, kernel and v86 version it was made with.
    memoryMB: 256,
    // The emulated NE2000 can stop sending ("transmit queue timed out"), so the card is virtio.
    networkCard: /** @type {"virtio"} */ ("virtio"),
    cmdline: [
        "rw root=host9p init=/bin/systemd console=ttyS0 loglevel=3",
        "8250.nr_uarts=2 systemd.status_unit_format=description",
        // The browser sandbox is the security boundary; these only cost time here.
        "mitigations=off",
        // Browsers pause a page in the background, which the kernel would report as a stuck processor.
        "nosoftlockup",
    ].join(" "),
    wasm: "vendor/v86/v86.wasm",
    wasmFallback: "vendor/v86/v86-fallback.wasm",
    bios: "vendor/bios/seabios.bin",
    // Built by image/build.sh. The kernel and initrd are in the file system.
    fsIndex: "debian/fs.json",
    fsFiles: "debian/files/",
    // Built by image/make-state.mjs. Names the current snapshot.
    manifest: "debian/manifest.json",
};

/** @typedef {"terminal" | "desktop"} Mode */

/** The shell prompt that ends the boot. */
export const PROMPT = "user@os-browser:";
