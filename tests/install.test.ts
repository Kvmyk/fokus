import { test, expect, beforeAll } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { binDir, serverConfigPath, type Os } from "../packages/platform";
import {
  apply,
  cleanupOldPrograms,
  detect,
  formatOutcomes,
  normalizeDomains,
  plan,
  programPath,
  realTools,
  uninstall,
  type Source,
  type Tools,
} from "../packages/mcp/install";

const root = resolve(".fokus/install-test");
beforeAll(() => rmSync(root, { recursive: true, force: true }));

/** A fake home folder with a space and Polish letters in its path. */
function home(name: string, env: Record<string, string> = {}) {
  const dir = join(root, name, "Jan Łukasz");
  mkdirSync(dir, { recursive: true });
  const os: Os = {
    platform: process.platform,
    home: dir,
    env: {
      HOME: dir,
      USERPROFILE: dir,
      APPDATA: join(dir, "AppData", "Roaming"),
      LOCALAPPDATA: join(dir, "AppData", "Local"),
      XDG_DATA_HOME: join(dir, ".local", "share"),
      XDG_CONFIG_HOME: join(dir, ".config"),
      PATH: "",
      ...env,
    },
  };
  const source: Source = {
    kind: "binary",
    path: join(root, name, "fokus-source"),
  };
  writeFileSync(source.path, "new");
  return { dir, os, source };
}
const fake = (
  os: Os,
  commands: Record<string, string> = {},
): Tools & { calls: string[][] } => {
  const calls: string[][] = [];
  return {
    ...realTools(os),
    which: (cmd) => commands[cmd],
    run: (file, args) => {
      calls.push([file, ...args]);
      return { status: 0, output: "" };
    },
    calls,
  };
};
const read = (path: string) => readFileSync(path, "utf8");

test("detects only present harnesses and a plan changes nothing", () => {
  const { dir, os, source } = home("detect");
  mkdirSync(join(dir, ".cursor"));
  const tools = fake(os, { claude: "/bin/claude" });
  expect(detect(os, tools).map((s) => s.id)).toEqual(["claude-code", "cursor"]);
  const p = plan(os, tools, { source, domains: ["sklep.pl"] });
  expect(p.steps[0].preview).toContain("mcp add --scope user fokus --");
  expect(existsSync(serverConfigPath(os))).toBe(false);
  expect(existsSync(programPath(os))).toBe(false);
  expect(
    plan(os, tools, { source, domains: [], only: ["cursor"] }).steps.map(
      (s) => s.id,
    ),
  ).toEqual(["cursor"]);
});

test("apply copies the program, writes config.json and merges entries", async () => {
  const { dir, os, source } = home("merge");
  const file = join(dir, ".cursor", "mcp.json");
  mkdirSync(join(dir, ".cursor"));
  writeFileSync(
    file,
    '{"mcpServers":{"other":{"command":"x"}},"theme":"dark"}',
  );
  const tools = fake(os);
  const out = await apply(
    os,
    tools,
    plan(os, tools, { source, domains: ["sklep.pl"] }),
    source,
  );
  expect(out.map((o) => [o.id, o.status])).toEqual([["cursor", "connected"]]);
  const json = JSON.parse(read(file));
  expect(json.theme).toBe("dark");
  expect(json.mcpServers.other).toEqual({ command: "x" });
  expect(json.mcpServers.fokus).toEqual({
    command: programPath(os),
    args: ["mcp", "--config", serverConfigPath(os)],
  });
  expect(json.mcpServers.fokus.command).toContain("Jan Łukasz");
  expect(read(programPath(os))).toBe("new");
  expect(read(file + ".fokus-kopia")).toContain('"theme":"dark"');
  const again = await apply(
    os,
    tools,
    plan(os, tools, { source, domains: [] }),
    source,
  );
  expect(again[0].status).toBe("updated");
  expect(Object.keys(JSON.parse(read(file)).mcpServers)).toEqual([
    "other",
    "fokus",
  ]);
  expect(read(file + ".fokus-kopia")).toBe(
    '{"mcpServers":{"other":{"command":"x"}},"theme":"dark"}',
  );
});

test("unreadable files are skipped with a snippet; empty and BOM files are fine", async () => {
  const { dir, os, source } = home("files");
  const cursor = join(dir, ".cursor", "mcp.json");
  mkdirSync(join(dir, ".cursor"));
  writeFileSync(cursor, "// x\n{}");
  const gemini = join(dir, ".gemini", "settings.json");
  mkdirSync(join(dir, ".gemini"));
  writeFileSync(gemini, '\uFEFF{"a":1}');
  const desktop =
    process.platform === "win32"
      ? join(os.env.APPDATA!, "Claude")
      : process.platform === "darwin"
        ? join(dir, "Library", "Application Support", "Claude")
        : undefined;
  if (desktop) {
    mkdirSync(desktop, { recursive: true });
    writeFileSync(join(desktop, "claude_desktop_config.json"), "");
  }
  const tools = fake(os);
  const out = await apply(
    os,
    tools,
    plan(os, tools, { source, domains: [] }),
    source,
  );
  const status = Object.fromEntries(out.map((o) => [o.id, o]));
  expect(status.cursor.status).toBe("skipped");
  expect(status.cursor.snippet).toContain('"fokus"');
  expect(read(cursor)).toBe("// x\n{}");
  expect(status.gemini.status).toBe("connected");
  expect(read(gemini).startsWith("\uFEFF")).toBe(false);
  expect(JSON.parse(read(gemini)).a).toBe(1);
  if (desktop) {
    expect(status["claude-desktop"].status).toBe("connected");
    expect(status["claude-desktop"].detail).toContain("Claude Desktop");
  }
});

test("codex without CLI gets one TOML table; uninstall restores the file", async () => {
  const { dir, os, source } = home("codex");
  mkdirSync(join(dir, ".codex"));
  const file = join(dir, ".codex", "config.toml");
  const original = '[model]\nname = "x"\n';
  writeFileSync(file, original);
  const tools = fake(os);
  expect(
    (
      await apply(os, tools, plan(os, tools, { source, domains: [] }), source)
    )[0].status,
  ).toBe("connected");
  const text = read(file);
  expect(text.split("[mcp_servers.fokus]")).toHaveLength(2);
  expect(text).toContain(`command = '${programPath(os)}'`);
  expect(text).toContain("Jan Łukasz");
  const second = await apply(
    os,
    tools,
    plan(os, tools, { source, domains: [] }),
    source,
  );
  expect(second[0].status).toBe("skipped");
  expect(read(file).split("[mcp_servers.fokus]")).toHaveLength(2);
  expect((await uninstall(os, tools))[0].status).toBe("removed");
  expect(read(file)).toBe(original);
});

test("uninstall removes only fokus entries and keeps the program and config.json", async () => {
  const { dir, os, source } = home("uninstall");
  const file = join(dir, ".cursor", "mcp.json");
  mkdirSync(join(dir, ".cursor"));
  writeFileSync(file, '{"mcpServers":{"other":{"command":"x"}}}');
  const tools = fake(os);
  await apply(
    os,
    tools,
    plan(os, tools, { source, domains: ["sklep.pl"] }),
    source,
  );
  const out = await uninstall(os, tools);
  expect(out.map((o) => o.status)).toEqual(["removed"]);
  expect(JSON.parse(read(file)).mcpServers).toEqual({
    other: { command: "x" },
  });
  expect(existsSync(programPath(os))).toBe(true);
  expect(existsSync(serverConfigPath(os))).toBe(true);
  expect((await uninstall(os, tools))[0].status).toBe("absent");
});

test("config.json keeps existing domains and adds the www variant", async () => {
  const { os, source } = home("domains");
  mkdirSync(join(serverConfigPath(os), ".."), { recursive: true });
  writeFileSync(serverConfigPath(os), '{"domains":["a.pl"],"language":"en"}');
  const tools = fake(os);
  await apply(
    os,
    tools,
    plan(os, tools, { source, domains: normalizeDomains(["sklep.pl"]) }),
    source,
  );
  const config = JSON.parse(read(serverConfigPath(os)));
  expect(config.domains).toEqual(["a.pl", "sklep.pl", "www.sklep.pl"]);
  expect(config.language).toBe("en");
  expect(
    normalizeDomains(["localhost:8080", " https://Sklep.pl/x ", ""]),
  ).toEqual(["localhost:8080", "sklep.pl", "www.sklep.pl"]);
  expect(() => normalizeDomains(["a b"])).toThrow("Wpisz adres");
  writeFileSync(serverConfigPath(os), "{broken");
  await expect(
    apply(os, tools, plan(os, tools, { source, domains: [] }), source),
  ).rejects.toThrow("corrupted");
});

test("a program in use is renamed aside and replaced; old copies are cleaned up", async () => {
  const { os, source } = home("update");
  mkdirSync(binDir(os), { recursive: true });
  writeFileSync(programPath(os), "old");
  const tools = fake(os);
  await apply(os, tools, plan(os, tools, { source, domains: [] }), source);
  expect(read(programPath(os))).toBe("new");
  const old = readdirSync(binDir(os)).filter((n) => n.startsWith("fokus.old-"));
  expect(old).toHaveLength(1);
  expect(read(join(binDir(os), old[0]))).toBe("old");
  cleanupOldPrograms(os);
  expect(
    readdirSync(binDir(os)).filter((n) => n.startsWith("fokus.old-")),
  ).toEqual([]);
});

test("Claude Desktop from the Microsoft Store is found", () => {
  const store =
    "C:\\U\\AppData\\Local\\Packages\\Claude_pzs8sxrjxfjjc\\LocalCache\\Roaming\\Claude";
  const win: Os = {
    platform: "win32",
    home: "C:\\U",
    env: {
      APPDATA: "C:\\U\\AppData\\Roaming",
      LOCALAPPDATA: "C:\\U\\AppData\\Local",
    },
  };
  const tools: Tools = {
    which: () => undefined,
    exists: (p) => p === store,
    listDir: (p) =>
      p === "C:\\U\\AppData\\Local\\Packages"
        ? ["Claude_pzs8sxrjxfjjc", "Other"]
        : [],
    run: () => ({ status: 0, output: "" }),
  };
  expect(detect(win, tools).map((s) => s.target)).toEqual([
    store + "\\claude_desktop_config.json",
  ]);
});

test("harness CLIs receive the right arguments", async () => {
  const bin = join(root, "cli-bin");
  const log = join(root, "cli.log");
  mkdirSync(bin, { recursive: true });
  for (const name of ["claude", "codex", "code", "gemini"]) {
    if (process.platform === "win32")
      writeFileSync(join(bin, name + ".cmd"), '@echo %~n0 %*>>"%LOG%"\r\n');
    else {
      writeFileSync(
        join(bin, name),
        '#!/bin/sh\nprintf \'%s\\n\' "${0##*/} $*" >> "$LOG"\n',
      );
      chmodSync(join(bin, name), 0o755);
    }
  }
  const { os, source } = home("cli", {
    PATH: bin,
    LOG: log,
    ...(process.env.ComSpec ? { ComSpec: process.env.ComSpec } : {}),
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    ...(process.env.PATHEXT ? { PATHEXT: process.env.PATHEXT } : {}),
  });
  const tools = realTools(os);
  expect(detect(os, tools).map((s) => s.id)).toEqual([
    "claude-code",
    "codex",
    "vscode",
    "gemini",
  ]);
  const out = await apply(
    os,
    tools,
    plan(os, tools, { source, domains: [] }),
    source,
  );
  expect(
    out.every((o) => o.status === "connected" || o.status === "updated"),
  ).toBe(true);
  await uninstall(os, tools, ["claude-code"]);
  const text = read(log).replaceAll('"', "");
  expect(text).toContain("claude mcp add --scope user fokus --");
  expect(text).toContain("codex mcp add fokus --");
  expect(text).toMatch(/code --add-mcp .*fokus/);
  expect(text).toContain("--config");
  expect(text.trim().split(/\r?\n/).at(-1)).toContain(
    "claude mcp remove --scope user fokus",
  );
  if (process.platform !== "win32") expect(text).toContain("Jan Łukasz");
});

test("a command cmd.exe cannot pass safely: Codex uses config.toml, Claude Code gets a snippet", async () => {
  const { dir, os, source } = home("unsafe");
  const tools: Tools = {
    ...fake(os, { codex: "C:/x/codex.cmd", claude: "C:/x/claude.cmd" }),
    run: () => ({ status: -2, output: "" }),
  };
  const out = await apply(
    os,
    tools,
    plan(os, tools, { source, domains: [] }),
    source,
  );
  const status = Object.fromEntries(out.map((o) => [o.id, o]));
  expect(status.codex.status).toBe("connected");
  expect(read(join(dir, ".codex", "config.toml"))).toContain(
    "[mcp_servers.fokus]",
  );
  expect(status["claude-code"].status).toBe("skipped");
  expect(status["claude-code"].snippet).toContain(
    "claude mcp add --scope user fokus --",
  );
  expect(formatOutcomes(out)).toContain("Codex: podłączono / connected");
  expect(formatOutcomes(out)).toContain("Run the command below");
  expect(formatOutcomes(out)).not.toContain("\\\\");
  const removedOut = await uninstall(os, tools, ["codex"]);
  expect(removedOut[0].status).toBe("removed");
  expect(read(join(dir, ".codex", "config.toml"))).not.toContain("fokus");
});
