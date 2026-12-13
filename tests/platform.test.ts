import { test, expect } from "bun:test";
import {
  binDir,
  dataDir,
  findBrowser,
  panelStatePath,
  reportsDir,
  serverConfigPath,
  type Os,
  type Probe,
} from "../packages/platform";

const win = {
  platform: "win32",
  env: { LOCALAPPDATA: "C:\\U\\a\\AppData\\Local" },
  home: "C:\\U\\a",
} as Os;
const mac = { platform: "darwin", env: {}, home: "/Users/a" } as Os;
const linux = {
  platform: "linux",
  env: { XDG_DATA_HOME: "/x" },
  home: "/home/a",
} as Os;

function probe(files: string[], commands: Record<string, string> = {}): Probe {
  return {
    exists: (path) => files.includes(path),
    which: (cmd) => commands[cmd],
    bundled: () => "/pw/chrome",
  };
}

test("data folders follow each system's convention", () => {
  expect(reportsDir(win)).toBe("C:\\U\\a\\AppData\\Local\\Fokus\\Raporty");
  expect(dataDir({ ...win, env: {} })).toBe("C:\\U\\a\\AppData\\Local\\Fokus");
  expect(panelStatePath(win)).toBe(
    "C:\\U\\a\\AppData\\Local\\Fokus\\panel.json",
  );
  expect(reportsDir(mac)).toBe(
    "/Users/a/Library/Application Support/Fokus/Raporty",
  );
  expect(serverConfigPath(mac)).toBe(
    "/Users/a/Library/Application Support/Fokus/config.json",
  );
  expect(reportsDir(linux)).toBe("/x/fokus/raporty");
  expect(binDir({ ...linux, env: {} })).toBe("/home/a/.local/share/fokus/bin");
});

test("browser search: FOKUS_BROWSER, bundled Chromium, then Edge or Chrome", () => {
  expect(
    findBrowser(
      { ...linux, env: { FOKUS_BROWSER: "/b" } },
      probe(["/b", "/pw/chrome"]),
    ),
  ).toBe("/b");
  expect(findBrowser(linux, probe(["/pw/chrome"]))).toBe("/pw/chrome");
  expect(findBrowser(linux, probe([], { chromium: "/usr/bin/chromium" }))).toBe(
    "/usr/bin/chromium",
  );
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  expect(findBrowser(mac, probe([chrome]))).toBe(chrome);
  const windowsChrome = "C:\\PF\\Google\\Chrome\\Application\\chrome.exe";
  expect(
    findBrowser(
      { platform: "win32", env: { ProgramFiles: "C:\\PF" }, home: "C:\\U" },
      probe([windowsChrome]),
    ),
  ).toBe(windowsChrome);
  expect(findBrowser(linux, probe([]))).toBeUndefined();
});

test("compiled programs are recognised, also with the encoded ~ Bun uses on Windows", async () => {
  const { isCompiled } = await import("../packages/platform");
  expect(isCompiled("file:///B:/%7EBUN/root/probe")).toBe(true);
  expect(isCompiled("file:///B:/~BUN/root/probe")).toBe(true);
  expect(isCompiled("file:///$bunfs/root/fokus")).toBe(true);
  expect(isCompiled("file:///C:/Users/Jan/fokus/packages/cli/index.ts")).toBe(
    false,
  );
});
