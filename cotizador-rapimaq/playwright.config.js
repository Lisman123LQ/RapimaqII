import { defineConfig } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

function detectarChromiumLocal() {
  const base = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  if (!fs.existsSync(base)) return undefined;
  const carpetas = fs
    .readdirSync(base)
    .filter((d) => d.startsWith("chromium-"))
    .sort()
    .reverse();
  for (const carpeta of carpetas) {
    const exe = path.join(base, carpeta, "chrome-win64", "chrome.exe");
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

const chromiumExe = detectarChromiumLocal();

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30000,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1366, height: 820 },
    screenshot: "only-on-failure",
    launchOptions: chromiumExe ? { executablePath: chromiumExe } : {},
  },
  webServer: {
    command: "python -m http.server 4173 --directory ..",
    url: "http://127.0.0.1:4173/index.html",
    reuseExistingServer: true,
    timeout: 15000,
  },
});
