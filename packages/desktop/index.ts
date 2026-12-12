import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { desktop } from "./server";

// Desktop scans always start without a CMS session or AI credentials.
delete process.env.FOKUS_TOKEN;
delete process.env.FOKUS_API_KEY;
const local = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
const windows = process.env.SystemRoot || "C:\\Windows";
const browsers = [
  process.env.FOKUS_BROWSER,
  chromium.executablePath(),
  ...[
    process.env.ProgramFiles,
    process.env["ProgramFiles(x86)"],
    local,
  ].flatMap((root) =>
    root
      ? [
          join(root, "Microsoft", "Edge", "Application", "msedge.exe"),
          join(root, "Google", "Chrome", "Application", "chrome.exe"),
        ]
      : [],
  ),
];
const binary = browsers.find((p) => p && existsSync(p));
if (binary) process.env.FOKUS_BROWSER = binary;
const openFolder = (path: string) => {
  spawn(join(windows, "explorer.exe"), [path], {
    stdio: "ignore",
    windowsHide: true,
  }).unref();
};
const app = desktop({ root: join(local, "Fokus", "Raporty"), openFolder });
if (process.argv.includes("--no-open")) {
  console.log(app.url.href);
} else {
  spawn(
    join(windows, "System32", "rundll32.exe"),
    ["url.dll,FileProtocolHandler", app.url.href],
    { stdio: "ignore", windowsHide: true },
  ).unref();
}
