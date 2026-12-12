#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { configSchema, reportSchema } from "../core";
import { Driver } from "../engine";
import { diff } from "../report";
import { Provider } from "../judge";
import { record } from "../journeys";
import { scan } from "./scan";

const json = async (path: string) => JSON.parse(await readFile(path, "utf8"));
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
      help: { type: "boolean", short: "h" },
    },
  });
  if (v.help || !cmd) {
    console.log(
      "fokus install-browser\nfokus scan URL [--config FILE] [--pages sitemap|FILE] [--journey woocommerce|FILE] [--judge] [--out DIR]\nfokus record URL --goal GOAL [--out FILE]\nfokus diff OLD.json NEW.json",
    );
    return;
  }
  if (cmd === "install-browser") {
    const compiled =
      import.meta.url.includes("/$bunfs/") ||
      import.meta.url.includes("/~BUN/");
    const command = compiled ? "bun" : process.execPath;
    const args = compiled
      ? ["x", "playwright-core@1.66.0"]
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
    const result = spawnSync(command, [...args, "install", "chromium"], {
      stdio: "inherit",
    });
    if (result.status !== 0) throw Error("Chromium install failed");
    return;
  }
  if (cmd === "diff" && url && other) {
    console.log(
      JSON.stringify(
        diff(
          reportSchema.parse(await json(url)),
          reportSchema.parse(await json(other)),
        ),
        null,
        2,
      ),
    );
    return;
  }
  if (!url || !["scan", "record"].includes(cmd)) throw Error("fokus --help");
  if (Bun.semver.satisfies(Bun.version, "<1.4.0"))
    throw Error(
      "Użyj Bun 1.4.5 lub pliku fokus.exe / Use Bun 1.4.5 or the compiled CLI",
    );
  const c = configSchema.parse(await json(v.config ?? "fokus.config.json"));
  if (cmd === "record") {
    if (!c.judge || !v.goal) throw Error("record: --goal + judge");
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
  console.error(e.message);
  process.exitCode = 1;
});
