import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Config } from "../core";
import { Domains } from "./domains";
import { Jobs } from "./jobs";
import { version } from "./reports";
import { instructions } from "./text";
import { register } from "./tools";

export type ServerOptions = {
  /** Domains may be empty: every host then needs a person's approval. */
  config: Config;
  configPath?: string;
  /** The reports folder. */
  root: string;
  /** How long scan_page waits before it hands over a jobId. */
  waitMs?: number;
  /** Time limit of a job for each page and viewport. */
  jobMsPerView?: number;
};

export function createServer(opts: ServerOptions) {
  const lang = opts.config.language;
  const server = new McpServer(
    { name: "fokus", title: "Fokus", version },
    { instructions },
  );
  const jobs = new Jobs();
  register({
    server,
    domains: new Domains(opts.config, lang, opts.configPath),
    jobs,
    root: opts.root,
    config: opts.config,
    lang,
    waitMs: opts.waitMs ?? 200000,
    jobMsPerView: opts.jobMsPerView ?? 300000,
  });
  return {
    server,
    jobs,
    /** Stops a running scan; its browser closes with it. */
    async close() {
      const active = jobs.active();
      if (active) await jobs.cancel(active.id);
    },
  };
}
