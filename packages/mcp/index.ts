import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { currentOs, defaultProbe, findBrowser, reportsDir } from "../platform";
import { mcpConfigSchema } from "./domains";
import { createServer } from "./server";
import { cleanupOldPrograms } from "./install";

export { createServer } from "./server";

async function readConfig(path: string | undefined) {
  if (!path) return mcpConfigSchema.parse({});
  let text: string;
  try {
    text = (await readFile(path, "utf8")).replace(/^﻿/, "");
  } catch {
    throw Error("Nie można odczytać pliku / Cannot read file: " + path);
  }
  const result = mcpConfigSchema.safeParse(
    (() => {
      try {
        return JSON.parse(text);
      } catch {
        throw Error("Niepoprawny JSON / Invalid JSON: " + path);
      }
    })(),
  );
  if (!result.success)
    throw Error(
      "Niepoprawny plik / Invalid file: " +
        path +
        "\n" +
        z.prettifyError(result.error),
    );
  return result.data;
}

/** `fokus mcp`: the MCP server on stdin and stdout. Logs go to stderr only. */
export async function runStdio(opts: { config?: string; out?: string }) {
  // stdout belongs to the protocol. Anything printed by mistake goes to stderr.
  console.log = console.error;
  console.info = console.error;
  delete process.env.FOKUS_TOKEN;
  delete process.env.FOKUS_API_KEY;
  const os = currentOs();
  cleanupOldPrograms(os);
  if (!process.env.FOKUS_BROWSER) {
    const browser = findBrowser(os, defaultProbe(os));
    if (browser) process.env.FOKUS_BROWSER = browser;
  }
  const configPath = opts.config ? resolve(opts.config) : undefined;
  // Read once: a model that edits the file cannot widen the list of hosts in this session.
  const config = await readConfig(configPath);
  const root = resolve(opts.out ?? reportsDir(os));
  await mkdir(root, { recursive: true });
  console.error(
    "Fokus MCP · dozwolone domeny / allowed hosts: " +
      (config.domains.join(", ") || "brak / none") +
      " · raporty / reports: " +
      root,
  );
  const made = createServer({ config, configPath, root });
  const transport = new StdioServerTransport();
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    setTimeout(() => process.exit(0), 5000).unref();
    void made
      .close()
      .catch(() => {})
      .finally(() => process.exit(0));
  };
  transport.onclose = shutdown;
  process.stdin.on("end", shutdown);
  process.stdin.on("close", shutdown);
  await made.server.connect(transport);
}
