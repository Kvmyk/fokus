import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

/** The system a path is computed for. Tests pass other systems than the current one. */
export type Os = {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  home: string;
};
export const currentOs = (): Os => ({
  platform: process.platform,
  env: process.env,
  home: homedir(),
});
/** Path functions of the given system, so paths for other systems can be computed too. */
export const pathsOf = (os: Os) =>
  os.platform === "win32" ? path.win32 : path.posix;
const paths = pathsOf;

/** Where Fokus keeps reports, its program copy and settings. */
export function dataDir(os: Os) {
  const { join } = paths(os);
  if (os.platform === "win32")
    return join(
      os.env.LOCALAPPDATA || join(os.home, "AppData", "Local"),
      "Fokus",
    );
  if (os.platform === "darwin")
    return join(os.home, "Library", "Application Support", "Fokus");
  return join(
    os.env.XDG_DATA_HOME || join(os.home, ".local", "share"),
    "fokus",
  );
}
export const reportsDir = (os: Os) =>
  paths(os).join(dataDir(os), os.platform === "linux" ? "raporty" : "Raporty");
export const binDir = (os: Os) => paths(os).join(dataDir(os), "bin");
export const serverConfigPath = (os: Os) =>
  paths(os).join(dataDir(os), "config.json");
export const panelStatePath = (os: Os) =>
  paths(os).join(dataDir(os), "panel.json");

export type Probe = {
  exists(path: string): boolean;
  which(cmd: string): string | undefined;
  bundled(): string | undefined;
};
export const defaultProbe = (os: Os): Probe => ({
  exists: existsSync,
  which: (cmd) =>
    Bun.which(cmd, { PATH: os.env.PATH ?? os.env.Path }) ?? undefined,
  bundled: () => {
    try {
      return chromium.executablePath();
    } catch {
      return undefined;
    }
  },
});

/** A Chromium-based browser: the configured one, Playwright's, then an installed Edge or Chrome. */
export function findBrowser(os: Os, probe: Probe) {
  const { join } = paths(os);
  const files = [os.env.FOKUS_BROWSER, probe.bundled()];
  if (os.platform === "win32")
    for (const root of [
      os.env.ProgramFiles,
      os.env["ProgramFiles(x86)"],
      os.env.LOCALAPPDATA || join(os.home, "AppData", "Local"),
    ])
      if (root)
        files.push(
          join(root, "Microsoft", "Edge", "Application", "msedge.exe"),
          join(root, "Google", "Chrome", "Application", "chrome.exe"),
        );
  if (os.platform === "darwin")
    files.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    );
  const found = files.find((p) => p && probe.exists(p));
  if (found || os.platform === "win32" || os.platform === "darwin")
    return found;
  for (const cmd of ["google-chrome", "chromium", "microsoft-edge"]) {
    const p = probe.which(cmd);
    if (p) return p;
  }
  return undefined;
}

/** True inside a program built with `bun build --compile`. On Windows Bun writes the ~ of B:/~BUN/ as %7E in module URLs. */
export const isCompiled = (moduleUrl: string) =>
  /\/(?:\$|%24)bunfs\/|\/(?:~|%7E)BUN\//i.test(moduleUrl);
