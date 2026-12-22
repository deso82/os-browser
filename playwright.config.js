import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
    testDir: "tests/e2e",
    timeout: 120_000,
    use: { baseURL: process.env.BASE_URL || "http://localhost:8080/os-browser/" },
    webServer: process.env.BASE_URL ? undefined : {
        command: "node scripts/serve.mjs",
        url: "http://localhost:8080/os-browser/",
    },
    projects: [
        { name: "chromium", use: devices["Desktop Chrome"] },
        { name: "firefox", use: devices["Desktop Firefox"] },
        { name: "webkit", use: devices["Desktop Safari"] },
        { name: "android", use: devices["Pixel 7"] },
        { name: "iphone", use: devices["iPhone 14"] },
    ],
});
