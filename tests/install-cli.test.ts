import { test, expect, beforeAll } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { serverConfigPath, type Os } from "../packages/platform";

const dir = resolve(".fokus/install-cli/Jan Łukasz");
const env: Record<string, string> = {
  HOME: dir,
  USERPROFILE: dir,
  APPDATA: join(dir, "AppData", "Roaming"),
  LOCALAPPDATA: join(dir, "AppData", "Local"),
  XDG_DATA_HOME: join(dir, ".local", "share"),
  XDG_CONFIG_HOME: join(dir, ".config"),
  PATH: "",
  ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
};
const os: Os = { platform: process.platform, home: dir, env };
const cursorFile = join(dir, ".cursor", "mcp.json");
beforeAll(() => {
  rmSync(resolve(".fokus/install-cli"), { recursive: true, force: true });
  mkdirSync(join(dir, ".cursor"), { recursive: true });
});

async function fokus(...args: string[]) {
  const proc = Bun.spawn(
    [process.execPath, "packages/cli/index.ts", "mcp", ...args],
    {
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, code };
}

test("without --yes and without a terminal nothing changes", async () => {
  const { stdout, code } = await fokus("install", "--domain", "sklep.pl");
  expect(code).toBe(2);
  expect(stdout).toContain("Cursor");
  expect(stdout).toContain("sklep.pl, www.sklep.pl");
  expect(stdout).toContain("Nothing changed");
  expect(existsSync(cursorFile)).toBe(false);
  expect(existsSync(serverConfigPath(os))).toBe(false);
});

test("--yes connects Cursor with the repository entry point", async () => {
  const { stdout, code } = await fokus(
    "install",
    "--domain",
    "sklep.pl",
    "--yes",
  );
  expect(code).toBe(0);
  expect(stdout).toContain("Cursor: podłączono / connected");
  const json = JSON.parse(readFileSync(cursorFile, "utf8"));
  expect(json.mcpServers.fokus.command).toBe(process.execPath);
  expect(json.mcpServers.fokus.args[0]).toBe(resolve("packages/cli/index.ts"));
  expect(json.mcpServers.fokus.args.slice(-3)).toEqual([
    "mcp",
    "--config",
    serverConfigPath(os),
  ]);
  const config = JSON.parse(readFileSync(serverConfigPath(os), "utf8"));
  expect(config.domains).toEqual(["sklep.pl", "www.sklep.pl"]);
});

test("uninstall --yes removes the entry; unknown --only and bad hosts are command errors", async () => {
  const unknown = await fokus("install", "--only", "cursor,notepad", "--yes");
  expect(unknown.code).toBe(1);
  expect(unknown.stderr).toContain(
    "claude-code, codex, vscode, cursor, claude-desktop, gemini",
  );
  const bad = await fokus("install", "--domain", "a b", "--yes");
  expect(bad.code).toBe(1);
  expect(bad.stderr).toContain("Wpisz adres");
  const extra = await fokus("connect");
  expect(extra.code).toBe(1);
  const out = await fokus("uninstall", "--yes");
  expect(out.code).toBe(0);
  expect(out.stdout).toContain("Cursor: usunięto / removed");
  expect(
    JSON.parse(readFileSync(cursorFile, "utf8")).mcpServers.fokus,
  ).toBeUndefined();
});

test("no detected assistant ends with code 2", async () => {
  rmSync(join(dir, ".cursor"), { recursive: true, force: true });
  const { stdout, code } = await fokus("install", "--yes");
  expect(code).toBe(2);
  expect(stdout).toContain("No supported AI assistant");
});
