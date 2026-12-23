// Serves the repository under /os-browser/, like GitHub Pages does.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const port = Number(process.env.PORT) || 8080;
const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".wasm": "application/wasm",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
};

createServer(async (request, response) => {
    let path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (!path.startsWith("/os-browser/")) {
        response.writeHead(302, { location: "/os-browser/" }).end();
        return;
    }
    path = path.slice("/os-browser/".length) || "index.html";
    try {
        const data = await readFile(join(root, normalize("/" + decodeURIComponent(path))));
        response.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(data);
    } catch {
        response.writeHead(404).end("Not found");
    }
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}/os-browser/`));
