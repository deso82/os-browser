import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
    testDir: "tests/e2e",
    timeout: 360_000,
    use: { baseURL: process.env.BASE_URL || "http://localhost:8080/os-browser/" },
    webServer: [
        // Stands in for the public relays of the chat.
        { command: "node scripts/relay.mjs", url: "http://localhost:8081" },
        ...process.env.BASE_URL ? [] : [{ command: "node scripts/serve.mjs", url: "http://localhost:8080/os-browser/" }],
    ],
    projects: [
        { name: "chromium", use: devices["Desktop Chrome"] },
        {
            name: "firefox",
            use: {
                ...devices["Desktop Firefox"],
                // Lets two browsers on one test machine connect directly (chat).
                launchOptions: { firefoxUserPrefs: {
                    "media.peerconnection.ice.loopback": true,
                    "media.peerconnection.ice.obfuscate_host_addresses": false,
                } },
            },
        },
        { name: "webkit", use: devices["Desktop Safari"] },
        { name: "android", use: devices["Pixel 7"] },
        { name: "iphone", use: devices["iPhone 14"] },
    ],
});
