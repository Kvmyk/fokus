#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { z } from "zod";
import playwright from "playwright-core/package.json" with { type: "json" };
import { configSchema, reportSchema } from "../core";
import { Driver } from "../engine";
import { diff } from "../report";
import { Provider } from "../judge";
import { record } from "../journeys";
import { scan } from "./scan";
import { runStdio } from "../mcp";
import { currentOs, isCompiled } from "../platform";
import {
  apply,
  detect,
  formatOutcomes,
  formatPlan,
  harnessIds,
  normalizeDomains,
  plan,
  realTools,
  sourceOf,
  uninstall,
  type HarnessId,
} from "../mcp/install";

const usage = `fokus install-browser
fokus scan URL [--config FILE] [--pages sitemap|FILE] [--journey woocommerce|FILE] [--judge] [--out DIR]
fokus record URL --goal GOAL [--config FILE] [--out FILE]
fokus diff OLD.json NEW.json
fokus mcp [--config FILE] [--out DIR]
fokus mcp install [--domain HOST]... [--only LIST] [--yes]
fokus mcp uninstall [--only LIST] [--yes]

Kod 0: skan zakończony. Kod 2: ostrzeżenia lub niepełny skan. Kod 1: błąd polecenia.
Exit 0: scan finished. Exit 2: warnings or a partial scan. Exit 1: command error.`;

async function json(path: string) {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    throw Error("Nie można odczytać pliku / Cannot read file: " + path);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw Error("Niepoprawny JSON / Invalid JSON: " + path);
  }
}
async function parse<T extends z.ZodType>(schema: T, path: string) {
  const result = schema.safeParse(await json(path));
  if (!result.success)
    throw Error(
      "Niepoprawny plik / Invalid file: " +
        path +
        "\n" +
        z.prettifyError(result.error),
    );
  return result.data as z.infer<T>;
}

/** Asks in a terminal; elsewhere only --yes saves. */
function confirmed(yes: boolean | undefined) {
  if (yes) return true;
  if (!process.stdin.isTTY) {
    console.log(
      "\nNic nie zmieniono. Dodaj --yes, żeby zapisać. / Nothing changed. Add --yes to save.",
    );
    return false;
  }
  const answer =
    prompt("\nZapisać te zmiany? / Save these changes? [t/N]") ?? "";
  if (/^(t|tak|y|yes)$/i.test(answer.trim())) return true;
  console.log("Nic nie zmieniono. / Nothing changed.");
  return false;
}

/** `fokus mcp install` and `fokus mcp uninstall`: connect Fokus to the AI assistants on this computer. */
async function assistants(
  action: "install" | "uninstall",
  v: { domain?: string[]; only?: string; yes?: boolean },
) {
  const only = v.only
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const unknown =
    only?.filter((id) => !harnessIds.includes(id as HarnessId)) ?? [];
  if (unknown.length)
    throw Error(
      `Nieznany asystent / Unknown assistant: ${unknown.join(", ")}\nDostępne / Available: ${harnessIds.join(", ")}`,
    );
  const ids = only as HarnessId[] | undefined;
  // Checked before anything is detected, so a typo never reaches the plan.
  const domains = normalizeDomains(
    (v.domain ?? []).flatMap((d) => d.split(/[\s,;]+/)),
  );
  const os = currentOs();
  const tools = realTools(os);
  const found = detect(os, tools).filter((s) => !ids || ids.includes(s.id));
  if (!found.length) {
    console.log(
      "Nie znaleziono obsługiwanego asystenta AI. / No supported AI assistant was found.\n" +
        "Obsługiwane / Supported: Claude Code, Codex, VS Code, Cursor, Claude Desktop, Gemini CLI.",
    );
    process.exitCode = 2;
    return;
  }
  if (action === "uninstall") {
    console.log(
      "Wpis fokus zniknie z / The fokus entry leaves:\n" +
        found.map((s) => `${s.name}: ${s.target}`).join("\n"),
    );
    if (!confirmed(v.yes)) return void (process.exitCode = 2);
    const outcomes = await uninstall(os, tools, ids);
    console.log("\n" + formatOutcomes(outcomes));
    if (outcomes.some((o) => o.status === "skipped")) process.exitCode = 2;
    return;
  }
  const source = sourceOf(
    import.meta.url,
    process.execPath,
    false,
    existsSync,
  )!;
  const p = plan(os, tools, { source, domains, only: ids });
  console.log(formatPlan(p));
  if (!confirmed(v.yes)) return void (process.exitCode = 2);
  const outcomes = await apply(os, tools, p, source);
  console.log("\n" + formatOutcomes(outcomes));
  if (outcomes.some((o) => o.status === "skipped")) process.exitCode = 2;
}

async function main() {
  const {
    positionals: [cmd, url, other],
    values: v,
  } = parseArgs({
    allowPositionals: true,
    options: {
      judge: { type: "boolean" },
      out: { type: "string" },
      pages: { type: "string" },
      journey: { type: "string" },
      config: { type: "string" },
      goal: { type: "string" },
      domain: { type: "string", multiple: true },
      only: { type: "string" },
      yes: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (v.help || !cmd) {
    console.log(usage);
    return;
  }
  if (cmd === "install-browser") {
    const compiled = isCompiled(import.meta.url);
    // A compiled program can act as Bun itself, so no separate Bun installation is needed.
    // The browser revision must match the bundled playwright-core version.
    const args = compiled
      ? ["x", "playwright-core@" + playwright.version]
      : [
          join(
            dirname(
              createRequire(import.meta.url).resolve(
                "playwright-core/package.json",
              ),
            ),
            "cli.js",
          ),
        ];
    const result = spawnSync(
      process.execPath,
      [...args, "install", "chromium"],
      {
        stdio: "inherit",
        env: compiled ? { ...process.env, BUN_BE_BUN: "1" } : process.env,
      },
    );
    if (result.status !== 0)
      throw Error("Nie zainstalowano Chromium / Chromium install failed");
    return;
  }
  if (cmd === "mcp") {
    if ((url && url !== "install" && url !== "uninstall") || other)
      throw Error(
        "Nieznane polecenie / Unknown command: mcp " +
          [url, other].filter(Boolean).join(" ") +
          "\n\n" +
          usage,
      );
    // The registered command runs this same Bun, so an old Bun would fail later in the assistant.
    if (Bun.semver.satisfies(Bun.version, "<1.4.5"))
      throw Error(
        "Użyj Bun 1.4.5 lub pliku fokus.exe / Use Bun 1.4.5 or the compiled CLI",
      );
    if (url === "install" || url === "uninstall") return assistants(url, v);
    return runStdio({ config: v.config, out: v.out });
  }
  if (!["scan", "record", "diff"].includes(cmd))
    throw Error(
      "Nieznane polecenie / Unknown command: " + cmd + "\n\n" + usage,
    );
  if (!url || (cmd === "diff" && !other))
    throw Error("Brak argumentu / Missing argument\n\n" + usage);
  if (cmd === "diff") {
    console.log(
      JSON.stringify(
        diff(await parse(reportSchema, url), await parse(reportSchema, other)),
        null,
        2,
      ),
    );
    return;
  }
  if (Bun.semver.satisfies(Bun.version, "<1.4.5"))
    throw Error(
      "Użyj Bun 1.4.5 lub pliku fokus.exe / Use Bun 1.4.5 or the compiled CLI",
    );
  const c = await parse(configSchema, v.config ?? "fokus.config.json");
  if (cmd === "record") {
    if (!c.judge || !v.goal)
      throw Error(
        "record wymaga --goal i sekcji judge w konfiguracji / record needs --goal and a judge section in the configuration",
      );
    const provider = new Provider(c.judge);
    const driver = await Driver.launch(c, url);
    try {
      const h = await driver.newPage({ viewport: c.viewports[0] });
      const steps = await record(h, url, v.goal, provider);
      await writeFile(v.out ?? "journey.json", JSON.stringify(steps, null, 2));
    } finally {
      await driver.close();
    }
    return;
  }
  const report = await scan(url, c, { ...v, out: v.out ?? "raport" });
  console.log(JSON.stringify(report.summary, null, 2));
  if (report.warnings.length) {
    console.error(report.warnings.join("\n"));
    process.exitCode = 2;
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
