// "claude" with the real "ant", against a stand-in for the API inside the guest, which has no network.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { path, startNodeGuest } from "../../image/guest.mjs";
import { GUEST } from "../../src/config.js";
import { setupArgs } from "../../src/vm/control.js";

const API = `
import http.server, json
class Api(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        with open("request", "w") as file:
            file.write(self.rfile.read(int(self.headers["content-length"])).decode())
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.end_headers()
        for event in [{"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Hel"}},
                      {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "lo\\x1b[2J"}},
                      {"type": "message_delta", "delta": {"stop_reason": "end_turn"}}]:
            self.wfile.write(f"event: {event['type']}\\ndata: {json.dumps(event)}\\n\\n".encode())
http.server.HTTPServer(("127.0.0.1", 8000), Api).serve_forever()
`;

test("claude sends the question and the piped text, and prints the answer", { timeout: 300_000 }, async t => {
    const { states } = JSON.parse(await readFile(path(GUEST.manifest), "utf8"));
    const guest = startNodeGuest(states.terminal.path);
    t.after(() => guest.emulator.destroy());
    await guest.started;
    await guest.request("setup", setupArgs({ cols: 200, rows: 33 }));
    await guest.run(`echo ${Buffer.from(API).toString("base64")} | base64 -d >api.py; (python3 api.py >/dev/null 2>&1 &)`);
    await guest.run("until (exec 3<>/dev/tcp/127.0.0.1/8000) 2>/dev/null; do sleep 1; done");
    await guest.run("export ANTHROPIC_BASE_URL=http://127.0.0.1:8000 ANTHROPIC_API_KEY=test");

    // Control characters in an answer do not reach the terminal.
    assert.equal(await guest.run("echo 'a: {b}' | claude what is this"), "Hello[2J");
    const request = JSON.parse(await guest.run("cat request"));
    assert.equal(request.model, "claude-opus-5-6");
    assert.deepEqual(request.messages, [{ role: "user", content: "what is this\n\na: {b}\n" }]);
});
