import assert from "node:assert/strict";
import { test } from "node:test";
import { relayAddress } from "../../src/net/relay.js";

test("accepts secure relay addresses and ends them with a slash", () => {
    assert.equal(relayAddress(" wss://relay.example/wisp "), "wisps://relay.example/wisp/");
    assert.equal(relayAddress("wisps://relay.example/"), "wisps://relay.example/");
    assert.equal(relayAddress("ws://localhost:6001"), "wisp://localhost:6001/");
});

test("rejects anything else", () => {
    for (const text of ["", "relay.example", "ws://relay.example/", "https://relay.example/", "fetch"]) {
        assert.equal(relayAddress(text), "", text);
    }
});
