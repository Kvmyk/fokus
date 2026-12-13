import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  binDir,
  isCompiled,
  pathsOf,
  serverConfigPath,
  type Os,
} from "../platform";
import { address, hosts } from "../desktop/address";
import { mcpConfigSchema } from "./domains";
import { readJsonObject, writeAtomic } from "./files";
import {
  commandLine,
  harnesses,
  type HarnessId,
  type Outcome,
  type Program,
  type Tools,
} from "./harnesses";

export type { HarnessId, Outcome, Program, Tools } from "./harnesses";
export type Source =
  | { kind: "binary"; path: string }
  | { kind: "script"; bun: string; entry: string };
export type Step = {
  id: HarnessId;
  name: string;
  via: "cli" | "file";
  target: string;
  preview: string;
};
export type Plan = {
  program: Program;
  configPath: string;
  domains: string[];
  steps: Step[];
  /** Where the program is copied; absent when the entry points at the repository. */
  installTo?: string;
};
export const harnessIds = harnesses.map((h) => h.id);

// cmd.exe expands or redirects on these characters even inside quotes.
const cmdUnsafe = /[%^&|<>!\r\n]/;
/** Quoting for the command line a .cmd script hands to its program (MSVCRT rules). */
const quote = (a: string) =>
  '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1") + '"';

export function runCommand(os: Os, file: string, args: string[]) {
  const options = {
    encoding: "utf8" as const,
    timeout: 30000,
    env: os.env as NodeJS.ProcessEnv,
    windowsHide: true,
  };
  let result;
  if (os.platform === "win32" && /\.(cmd|bat)$/i.test(file)) {
    // npm installs claude, codex and code as .cmd scripts, which only cmd.exe can start.
    if ([file, ...args].some((a) => cmdUnsafe.test(a)))
      return { status: -2, output: "" };
    result = spawnSync(
      os.env.ComSpec ?? "cmd.exe",
      ["/d", "/s", "/c", '"' + [file, ...args].map(quote).join(" ") + '"'],
      { ...options, windowsVerbatimArguments: true },
    );
  } else result = spawnSync(file, args, options);
  return {
    status: result.status ?? -1,
    output: String(result.stdout ?? "") + String(result.stderr ?? ""),
  };
}

export function realTools(os: Os): Tools {
  return {
    which: (cmd) =>
      Bun.which(cmd, { PATH: os.env.PATH ?? os.env.Path ?? "" }) ?? undefined,
    exists: existsSync,
    listDir: (path) => {
      try {
        return readdirSync(path);
      } catch {
        return [];
      }
    },
    run: (file, args) => runCommand(os, file, args),
  };
}

/** The program to register: this compiled file, fokus.exe next to the panel, or the repository's sources. */
export function sourceOf(
  moduleUrl: string,
  execPath: string,
  panel: boolean,
  exists: (path: string) => boolean,
): Source | undefined {
  const compiled = isCompiled(moduleUrl);
  if (!compiled)
    return {
      kind: "script",
      bun: execPath,
      entry: fileURLToPath(new URL("../cli/index.ts", moduleUrl)),
    };
  if (!panel) return { kind: "binary", path: execPath };
  const beside = resolve(dirname(execPath), "fokus.exe");
  return exists(beside) ? { kind: "binary", path: beside } : undefined;
}

export const programPath = (os: Os) =>
  pathsOf(os).join(binDir(os), os.platform === "win32" ? "fokus.exe" : "fokus");

/** Hosts from what a person typed: each address and its www variant. */
export function normalizeDomains(inputs: string[]) {
  const out = new Set<string>();
  for (const input of inputs.map((s) => s.trim()).filter(Boolean))
    for (const host of hosts(address(input))) out.add(host);
  return [...out];
}

const placeholder = (os: Os): Program => ({
  command: programPath(os),
  args: ["mcp", "--config", serverConfigPath(os)],
});
function stepsFor(os: Os, tools: Tools, program: Program): Step[] {
  return harnesses.flatMap((h) =>
    h.find({ os, tools }).map((t) => ({
      id: h.id,
      name: h.name,
      ...t,
      preview: h.preview(t, program),
    })),
  );
}

/** Harnesses found on this computer. Nothing is written. */
export const detect = (os: Os, tools: Tools) =>
  stepsFor(os, tools, placeholder(os));

export function plan(
  os: Os,
  tools: Tools,
  opts: { source: Source; domains: string[]; only?: HarnessId[] },
): Plan {
  const configPath = serverConfigPath(os);
  const program: Program =
    opts.source.kind === "binary"
      ? { command: programPath(os), args: ["mcp", "--config", configPath] }
      : {
          command: opts.source.bun,
          args: [opts.source.entry, "mcp", "--config", configPath],
        };
  return {
    program,
    configPath,
    domains: opts.domains,
    steps: stepsFor(os, tools, program).filter(
      (s) => !opts.only || opts.only.includes(s.id),
    ),
    ...(opts.source.kind === "binary" ? { installTo: program.command } : {}),
  };
}

function installProgram(os: Os, from: string) {
  const target = programPath(os);
  if (resolve(from) === resolve(target)) return;
  mkdirSync(binDir(os), { recursive: true });
  // Windows cannot overwrite a running program but can rename it.
  if (existsSync(target))
    renameSync(
      target,
      pathsOf(os).join(
        binDir(os),
        `fokus.old-${Date.now()}${os.platform === "win32" ? ".exe" : ""}`,
      ),
    );
  copyFileSync(from, target);
  if (os.platform !== "win32") chmodSync(target, 0o755);
}

function writeServerConfig(path: string, domains: string[]) {
  let current: Record<string, unknown> = {};
  let listed: string[] = [];
  if (existsSync(path)) {
    const read = readJsonObject(path);
    const parsed = read.ok ? mcpConfigSchema.safeParse(read.value) : undefined;
    if (!read.ok || !parsed?.success)
      throw Error(`Plik ${path} jest uszkodzony / File ${path} is corrupted`);
    current = read.value;
    listed = parsed.data.domains;
  }
  writeAtomic(
    path,
    JSON.stringify(
      { ...current, domains: [...new Set([...listed, ...domains])] },
      null,
      2,
    ) + "\n",
  );
}

const byId = (id: HarnessId) => harnesses.find((h) => h.id === id)!;

export async function apply(os: Os, tools: Tools, p: Plan, source: Source) {
  if (source.kind === "binary") installProgram(os, source.path);
  writeServerConfig(p.configPath, p.domains);
  return p.steps.map((step): Outcome => {
    const h = byId(step.id);
    const file = step.via === "file" ? { file: step.target } : {};
    try {
      return {
        id: h.id,
        name: h.name,
        ...file,
        ...h.add({ os, tools }, step, p.program),
      };
    } catch (e) {
      return {
        id: h.id,
        name: h.name,
        ...file,
        status: "skipped",
        detail: String(e).slice(0, 300),
      };
    }
  });
}

export async function uninstall(os: Os, tools: Tools, only?: HarnessId[]) {
  return detect(os, tools)
    .filter((s) => !only || only.includes(s.id))
    .map((step): Outcome => {
      const h = byId(step.id);
      try {
        return { id: h.id, name: h.name, ...h.remove({ os, tools }, step) };
      } catch (e) {
        return {
          id: h.id,
          name: h.name,
          status: "skipped",
          detail: String(e).slice(0, 300),
        };
      }
    });
}

/** Old program copies set aside by an update. One still in use stays until the next start. */
export function cleanupOldPrograms(os: Os) {
  const dir = binDir(os);
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names.filter((n) => n.startsWith("fokus.old-")))
    try {
      rmSync(pathsOf(os).join(dir, name), { force: true });
    } catch {}
}

const shown = (p: Program) => commandLine([p.command, ...p.args]);

/** What install will do, before anything is written. */
export function formatPlan(p: Plan) {
  return [
    p.installTo
      ? `Program: ${p.installTo}`
      : `Program (z repozytorium / from the repository): ${shown(p.program)}`,
    `Ustawienia serwera / Server settings: ${p.configPath}`,
    `Dodane domeny / Added hosts: ${p.domains.join(", ") || "brak / none"}`,
    "",
    ...p.steps.map((s) => `${s.name}: ${s.preview}`),
  ].join("\n");
}

const words: Record<Outcome["status"], string> = {
  connected: "podłączono / connected",
  updated: "zaktualizowano / updated",
  skipped: "pominięto / skipped",
  removed: "usunięto / removed",
  absent: "brak wpisu / no entry",
};

export function formatOutcomes(outcomes: Outcome[]) {
  return outcomes
    .flatMap((o) => [
      `${o.name}: ${words[o.status]} · ${o.detail}`,
      ...(o.snippet
        ? [
            ...(o.file
              ? [`  Wpis do wklejenia w / Entry to paste into: ${o.file}`]
              : []),
            ...o.snippet.split("\n").map((l) => "    " + l),
          ]
        : []),
    ])
    .join("\n");
}
