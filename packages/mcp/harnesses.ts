import { pathsOf, type Os } from "../platform";
import {
  removeEntry,
  setEntry,
  tomlAppend,
  tomlBlock,
  tomlRemove,
} from "./files";

export type Tools = {
  which(cmd: string): string | undefined;
  exists(path: string): boolean;
  listDir(path: string): string[];
  /** Status -2 means the command was not run because cmd.exe could not pass its arguments safely. */
  run(file: string, args: string[]): { status: number; output: string };
};
export type HarnessId =
  "claude-code" | "codex" | "vscode" | "cursor" | "claude-desktop" | "gemini";
export type Program = { command: string; args: string[] };
export type Target = { via: "cli" | "file"; target: string };
export type Outcome = {
  id: HarnessId;
  name: string;
  status: "connected" | "updated" | "skipped" | "removed" | "absent";
  detail: string;
  snippet?: string;
  /** The settings file, when the harness is configured through one. */
  file?: string;
};
type Context = { os: Os; tools: Tools };
export type Harness = {
  id: HarnessId;
  name: string;
  find(ctx: Context): Target[];
  preview(t: Target, program: Program): string;
  add(ctx: Context, t: Target, program: Program): Omit<Outcome, "id" | "name">;
  remove(ctx: Context, t: Target): Omit<Outcome, "id" | "name">;
};

/** A command line to show or paste into a terminal: paths keep single backslashes. */
export const commandLine = (parts: string[]) =>
  parts
    .map((s) => (/[\s"]/.test(s) ? '"' + s.replace(/"/g, '\\"') + '"' : s))
    .join(" ");
const line = commandLine;
const removed = {
  status: "removed" as const,
  detail: "Usunięto wpis fokus. / Removed the fokus entry.",
};
const absent = {
  status: "absent" as const,
  detail: "Nie było wpisu fokus. / There was no fokus entry.",
};
const runIt =
  "Polecenie się nie udało. Uruchom poniższe polecenie w terminalu / The command failed. Run the command below in a terminal";
const failed = (output: string, snippet: string, how = runIt) => ({
  status: "skipped" as const,
  detail: how + (output.trim() ? ": " + output.trim().slice(0, 300) : "."),
  snippet,
});
const json = (key: string, value: unknown) =>
  JSON.stringify({ [key]: { fokus: value } }, null, 2);

/** A harness configured through a JSON settings file. */
function jsonFile(
  id: HarnessId,
  name: string,
  restart: string,
  key: string,
  files: (ctx: Context) => string[],
): Harness {
  return {
    id,
    name,
    find: (ctx) => files(ctx).map((target) => ({ via: "file", target })),
    preview: (t) => `${t.target} (${key}.fokus)`,
    add(_ctx, t, program) {
      const value = { command: program.command, args: program.args };
      const result = setEntry(t.target, key, "fokus", value);
      if ("skipped" in result)
        return {
          status: "skipped",
          detail: result.skipped,
          snippet: json(key, value),
        };
      return { status: result.status, detail: restart };
    },
    remove(_ctx, t) {
      const result = removeEntry(t.target, key, "fokus");
      if ("skipped" in result)
        return { status: "skipped", detail: result.skipped };
      return result.status === "removed" ? removed : absent;
    },
  };
}

type Result = Omit<Outcome, "id" | "name">;

/** A harness with its own `mcp add` and `mcp remove` commands. */
function cli(bin: string, restart: string, add: string[], remove: string[]) {
  const command = (p: Program) => [...add, "--", p.command, ...p.args];
  const snippet = (p: Program) => line([bin, ...command(p)]);
  return {
    snippet,
    preview: (t: Target, p: Program) => line([t.target, ...command(p)]),
    /** Undefined when cmd.exe could not pass the arguments safely, so nothing ran. */
    tryAdd(ctx: Context, t: Target, p: Program): Result | undefined {
      const before = ctx.tools.run(t.target, remove);
      if (before.status === -2) return undefined;
      const result = ctx.tools.run(t.target, command(p));
      if (result.status !== 0) return failed(result.output, snippet(p));
      return {
        status: before.status === 0 ? "updated" : "connected",
        detail: restart,
      };
    },
    tryRemove(ctx: Context, t: Target): Result | undefined {
      const result = ctx.tools.run(t.target, remove);
      if (result.status === -2) return undefined;
      return result.status === 0 ? removed : absent;
    },
  };
}

const appData = ({ os }: Context) =>
  os.env.APPDATA || pathsOf(os).join(os.home, "AppData", "Roaming");
const localAppData = ({ os }: Context) =>
  os.env.LOCALAPPDATA || pathsOf(os).join(os.home, "AppData", "Local");

const claudeCode = cli(
  "claude",
  "Zacznij nową sesję Claude Code. / Start a new Claude Code session.",
  ["mcp", "add", "--scope", "user", "fokus"],
  ["mcp", "remove", "--scope", "user", "fokus"],
);
const codexRestart = "Uruchom ponownie Codex. / Restart Codex.";
const codex = cli(
  "codex",
  codexRestart,
  ["mcp", "add", "fokus"],
  ["mcp", "remove", "fokus"],
);
const codexFile = (os: Os) =>
  pathsOf(os).join(os.home, ".codex", "config.toml");
function codexAppend(path: string, p: Program): Result {
  return tomlAppend(path, "fokus", p.command, p.args) === "exists"
    ? {
        status: "skipped",
        detail: "Wpis fokus już istnieje / The fokus entry exists.",
        snippet: tomlBlock("fokus", p.command, p.args),
      }
    : { status: "connected", detail: codexRestart };
}
const codexRemove = (path: string): Result =>
  tomlRemove(path, "fokus") === "removed" ? removed : absent;

export const harnesses: Harness[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    find: ({ tools }) => {
      const target = tools.which("claude");
      return target ? [{ via: "cli", target }] : [];
    },
    preview: claudeCode.preview,
    add: (ctx, t, p) =>
      claudeCode.tryAdd(ctx, t, p) ?? failed("", claudeCode.snippet(p)),
    remove: (ctx, t) =>
      claudeCode.tryRemove(ctx, t) ?? {
        status: "skipped",
        detail:
          "Usuń wpis poleceniem / Remove the entry with: claude mcp remove --scope user fokus",
      },
  },
  {
    id: "codex",
    name: "Codex",
    find: ({ os, tools }) => {
      const target = tools.which("codex");
      if (target) return [{ via: "cli", target }];
      return tools.exists(pathsOf(os).dirname(codexFile(os)))
        ? [{ via: "file", target: codexFile(os) }]
        : [];
    },
    preview: (t, p) =>
      t.via === "cli"
        ? codex.preview(t, p)
        : `${t.target} ([mcp_servers.fokus])`,
    // When cmd.exe cannot pass the arguments safely, the settings file is edited instead.
    add: (ctx, t, p) =>
      t.via === "cli"
        ? (codex.tryAdd(ctx, t, p) ?? codexAppend(codexFile(ctx.os), p))
        : codexAppend(t.target, p),
    remove: (ctx, t) =>
      t.via === "cli"
        ? (codex.tryRemove(ctx, t) ?? codexRemove(codexFile(ctx.os)))
        : codexRemove(t.target),
  },
  {
    id: "vscode",
    name: "VS Code",
    find: ({ tools }) => {
      const target = tools.which("code") ?? tools.which("code-insiders");
      return target ? [{ via: "cli", target }] : [];
    },
    preview: (t, p) =>
      line([
        t.target,
        "--add-mcp",
        JSON.stringify({ name: "fokus", command: p.command, args: p.args }),
      ]),
    add(ctx, t, p) {
      const config = JSON.stringify({
        name: "fokus",
        command: p.command,
        args: p.args,
      });
      const result = ctx.tools.run(t.target, ["--add-mcp", config]);
      if (result.status !== 0)
        return failed(
          result.output,
          json("servers", { type: "stdio", command: p.command, args: p.args }),
          "Polecenie się nie udało. Dodaj poniższy wpis w VS Code poleceniem MCP: Open User Configuration / The command failed. Add the entry below in VS Code with MCP: Open User Configuration",
        );
      return {
        status: "connected",
        detail:
          "Serwer pojawi się w VS Code na liście MCP. / The server appears in VS Code's MCP list.",
      };
    },
    // VS Code has no remove command, so the entry leaves the profile's mcp.json.
    remove(ctx, t) {
      const { os } = ctx;
      const { join } = pathsOf(os);
      const folder = /insiders/i.test(t.target) ? "Code - Insiders" : "Code";
      const base =
        os.platform === "win32"
          ? appData(ctx)
          : os.platform === "darwin"
            ? join(os.home, "Library", "Application Support")
            : os.env.XDG_CONFIG_HOME || join(os.home, ".config");
      const result = removeEntry(
        join(base, folder, "User", "mcp.json"),
        "servers",
        "fokus",
      );
      if ("skipped" in result)
        return {
          status: "skipped",
          detail:
            "Usuń serwer fokus w VS Code: MCP: List Servers → fokus → Remove / Remove the fokus server in VS Code: MCP: List Servers → fokus → Remove.",
        };
      return result.status === "removed" ? removed : absent;
    },
  },
  jsonFile(
    "cursor",
    "Cursor",
    "Uruchom ponownie Cursor. / Restart Cursor.",
    "mcpServers",
    ({ os, tools }) => {
      const folder = pathsOf(os).join(os.home, ".cursor");
      return tools.exists(folder) ? [pathsOf(os).join(folder, "mcp.json")] : [];
    },
  ),
  jsonFile(
    "claude-desktop",
    "Claude Desktop",
    "Uruchom ponownie Claude Desktop, zamykając go także w zasobniku systemowym. / Restart Claude Desktop, quitting it from the system tray too.",
    "mcpServers",
    (ctx) => {
      const { os, tools } = ctx;
      const { join } = pathsOf(os);
      const folders =
        os.platform === "win32"
          ? [
              join(appData(ctx), "Claude"),
              // The Microsoft Store version keeps its settings in a package folder.
              ...tools
                .listDir(join(localAppData(ctx), "Packages"))
                .filter((d) => /^Claude_/.test(d))
                .map((d) =>
                  join(
                    localAppData(ctx),
                    "Packages",
                    d,
                    "LocalCache",
                    "Roaming",
                    "Claude",
                  ),
                ),
            ]
          : os.platform === "darwin"
            ? [join(os.home, "Library", "Application Support", "Claude")]
            : [];
      return folders
        .filter((f) => tools.exists(f))
        .map((f) => join(f, "claude_desktop_config.json"));
    },
  ),
  // Gemini CLI may read --config after the command as its own option, so its settings file is edited instead.
  jsonFile(
    "gemini",
    "Gemini CLI",
    "Uruchom ponownie Gemini CLI. / Restart Gemini CLI.",
    "mcpServers",
    ({ os, tools }) => {
      const folder = pathsOf(os).join(os.home, ".gemini");
      return tools.which("gemini") || tools.exists(folder)
        ? [pathsOf(os).join(folder, "settings.json")]
        : [];
    },
  ),
];
