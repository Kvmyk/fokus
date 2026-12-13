import { join } from "node:path";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { realTools, sourceOf } from "../mcp/install";
import { currentOs, defaultProbe, findBrowser, reportsDir } from "../platform";
import { desktop } from "./server";

// Desktop scans always start without a CMS session or AI credentials.
delete process.env.FOKUS_TOKEN;
delete process.env.FOKUS_API_KEY;
const os = currentOs();
const windows = process.env.SystemRoot || "C:\\Windows";
const binary = findBrowser(os, defaultProbe(os));
if (binary) process.env.FOKUS_BROWSER = binary;
const openFolder = (path: string) => {
  spawn(join(windows, "explorer.exe"), [path], {
    stdio: "ignore",
    windowsHide: true,
  }).unref();
};
const app = desktop({
  root: reportsDir(os),
  openFolder,
  assistants: {
    os,
    tools: realTools(os),
    source: sourceOf(import.meta.url, process.execPath, true, existsSync),
  },
});
if (process.argv.includes("--no-open")) {
  console.log(app.url.href);
} else {
  spawn(
    join(windows, "System32", "rundll32.exe"),
    ["url.dll,FileProtocolHandler", app.url.href],
    { stdio: "ignore", windowsHide: true },
  ).unref();
}
