// Copies third-party runtime files into vendor/. Pages serves the repository
// as is, so these files are committed. CI checks that they match package.json.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

// SeaBIOS is not part of the v86 npm package.
const BIOS_URL = "https://raw.githubusercontent.com/copy/v86/3d290f2fcdde31e41a70374fc87fc6ba19bc6849/";

const FROM_NPM = {
    "v86/libv86.mjs": "v86/build/libv86.mjs",
    "v86/v86.wasm": "v86/build/v86.wasm",
    "v86/v86-fallback.wasm": "v86/build/v86-fallback.wasm",
    "v86/LICENSE": "v86/LICENSE",
    "xterm/xterm.mjs": "@xterm/xterm/lib/xterm.mjs",
    "xterm/xterm.css": "@xterm/xterm/css/xterm.css",
    "xterm/addon-fit.mjs": "@xterm/addon-fit/lib/addon-fit.mjs",
    "xterm/LICENSE": "@xterm/xterm/LICENSE",
    "xterm/LICENSE.addon-fit": "@xterm/addon-fit/LICENSE",
};

const root = new URL("../", import.meta.url);

async function save(name, data) {
    const target = new URL(`vendor/${name}`, root);
    await mkdir(new URL(".", target), { recursive: true });
    await writeFile(target, data);
}

for (const [name, source] of Object.entries(FROM_NPM)) {
    let data = await readFile(new URL(`node_modules/${source}`, root));
    if (name.endsWith(".mjs")) {
        // Source maps are not shipped.
        data = Buffer.from(data.toString().replace(/\n\/\/# sourceMappingURL=.*\n?$/, "\n"));
    }
    await save(name, data);
}

// Trystero is many modules; the page gets them as one file.
const bundle = await build({ entryPoints: ["trystero"], bundle: true, format: "esm", platform: "browser", minify: true, write: false });
await save("trystero/trystero.mjs", bundle.outputFiles[0].contents);
await save("trystero/LICENSE", await readFile(new URL("node_modules/trystero/LICENSE", root)));
await save("trystero/LICENSE.noble-secp256k1", await readFile(new URL("node_modules/@noble/secp256k1/LICENSE", root)));

// Lets the type checker use the npm types for the vendored modules.
const TYPES = {
    "v86/libv86.d.mts": 'export { V86 } from "v86";\n',
    "xterm/xterm.d.mts": 'export { Terminal } from "@xterm/xterm";\n',
    "trystero/trystero.d.mts": 'export { getRelaySockets, joinRoom } from "trystero";\n',
    "xterm/addon-fit.d.mts": 'export { FitAddon } from "@xterm/addon-fit";\n',
};
for (const [name, text] of Object.entries(TYPES)) await save(name, text);

const BIOS = {
    "seabios.bin": "73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98",
};
for (const [file, sha256] of Object.entries(BIOS)) {
    const response = await fetch(`${BIOS_URL}bios/${file}`);
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    const actual = createHash("sha256").update(data).digest("hex");
    if (actual !== sha256) throw new Error(`${file}: sha256 is ${actual}`);
    await save(`bios/${file}`, data);
}
const license = await fetch(`${BIOS_URL}bios/COPYING.LESSER`);
if (!license.ok) throw new Error(`COPYING.LESSER: HTTP ${license.status}`);
await save("bios/COPYING.LESSER", Buffer.from(await license.arrayBuffer()));
