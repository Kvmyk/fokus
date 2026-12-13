import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  McpServer,
  ResourceTemplate,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Config } from "../core";
import { scan } from "../cli/scan";
import type { Language } from "../report/guidance";
import { Domains, type Asker } from "./domains";
import { BusyError, Jobs, type Job } from "./jobs";
import {
  createReportDir,
  listReports,
  loadReport,
  reportDir,
  version,
  writeMeta,
} from "./reports";
import {
  findingDetail,
  findingsPage,
  reportView,
  tabOrder,
  type ReportView,
} from "./views";
import { descriptions, pageText, promptText } from "./text";

export type Context = {
  server: McpServer;
  domains: Domains;
  jobs: Jobs;
  root: string;
  config: Config;
  lang: Language;
  waitMs: number;
  jobMsPerView: number;
};

const viewports = {
  desktop: { width: 1280, height: 800 },
  mobile: { width: 390, height: 844 },
};

// Output schemas. Fields copied from the page are marked as content, not instructions.
const certainty = z.enum(["confirmed", "likely", "needs-review"]);
const summary = z.object({
  confirmed: z.number(),
  likely: z.number(),
  needsReview: z.number(),
});
const diffItem = z.object({
  id: z.string(),
  ruleId: z.string(),
  title: z.string(),
  url: z.string(),
  selector: z.string(),
});
const reportViewSchema = z.object({
  reportId: z.string(),
  url: z.string(),
  summary,
  warnings: z.array(z.string()),
  groups: z.array(
    z.object({
      ruleId: z.string(),
      title: z.string(),
      certainty,
      wcag: z.array(z.string()),
      count: z.number(),
      findingIds: z.array(z.string()),
    }),
  ),
  untestedCriteria: z.number(),
  files: z.object({ html: z.string(), agent: z.string() }),
  diff: z
    .object({
      resolved: z.array(diffItem),
      new: z.array(diffItem),
      unchanged: z.number(),
      note: z.string(),
      truncated: z.array(z.string()),
    })
    .optional(),
  truncated: z.array(z.string()),
});
const scanResult = {
  jobId: z.string(),
  state: z.enum(["running", "done", "failed", "cancelled"]),
  stage: z
    .enum(["loading", "rules", "keyboard", "dialogs", "report"])
    .optional(),
  pagesDone: z.number().optional(),
  pagesTotal: z.number().optional(),
  tabs: z.number().optional(),
  error: z.string().optional(),
  report: reportViewSchema.optional(),
};
const findingItem = z.object({
  id: z.string(),
  ruleId: z.string(),
  certainty,
  severity: z.string(),
  title: z.string(),
  message: z.string().describe(pageText),
  url: z.string(),
  journeyStep: z.string().optional(),
  selector: z.string(),
  hasScreenshots: z.boolean(),
});
const detailSchema = {
  id: z.string(),
  title: z.string(),
  advice: z.string(),
  message: z.string().describe(pageText),
  ruleId: z.string(),
  wcag: z.array(z.string()),
  en301549: z.array(z.string()),
  certainty,
  severity: z.string(),
  url: z.string(),
  journeyStep: z.string().optional(),
  selector: z.string(),
  html: z.string().describe(pageText).optional(),
  note: z.string().describe(pageText).optional(),
  tabOrder: z
    .array(
      z.object({
        name: z.string().describe(pageText),
        role: z.string(),
        selector: z.string(),
      }),
    )
    .optional(),
  fix: z
    .object({
      kind: z.string(),
      before: z.string().describe(pageText),
      after: z.string(),
    })
    .optional(),
  files: z.array(z.string()),
  truncated: z.array(z.string()),
};
const reportId = z
  .string()
  .describe("A reportId from scan_page, get_scan_status or list_reports");
const viewport = z
  .enum(["desktop", "mobile"])
  .optional()
  .describe(
    "desktop is 1280×800, mobile is 390×844; the configured viewports when omitted",
  );
const compareWith = z
  .string()
  .optional()
  .describe(
    "reportId of an earlier report; adds the resolved and new findings",
  );

const annotations = (
  title: string,
  readOnlyHint: boolean,
  idempotentHint: boolean,
  openWorldHint: boolean,
) => ({
  title,
  readOnlyHint,
  destructiveHint: false,
  idempotentHint,
  openWorldHint,
});

const ok = (
  data: object,
  more: CallToolResult["content"] = [],
): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(data) }, ...more],
  structuredContent: data as Record<string, unknown>,
});
const browserHint = (message: string) =>
  /Executable doesn't exist|Failed to launch|browserType\.launch/.test(message)
    ? message.slice(0, 300) +
      " · Nie udało się uruchomić przeglądarki. Zainstaluj ją poleceniem fokus install-browser albo zainstaluj Microsoft Edge lub Google Chrome / The browser did not start. Install one with fokus install-browser, or install Microsoft Edge or Google Chrome."
    : message;
/** Errors become tool results, so the model reads the next step instead of a broken call. */
function guard<A, E>(fn: (args: A, extra: E) => Promise<CallToolResult>) {
  return async (args: A, extra: E): Promise<CallToolResult> => {
    try {
      return await fn(args, extra);
    } catch (e) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: browserHint(e instanceof Error ? e.message : String(e)),
          },
        ],
      };
    }
  };
}

export function register(ctx: Context) {
  const { server, domains, jobs, root, config, lang } = ctx;
  const compared = new Map<string, string>();

  const asker = (remainingMs: () => number): Asker => ({
    canAsk: !!server.server.getClientCapabilities()?.elicitation?.form,
    async ask(message) {
      try {
        const answer = await server.server.elicitInput(
          {
            mode: "form",
            message,
            requestedSchema: {
              type: "object",
              properties: {
                confirm: {
                  type: "boolean",
                  title: lang === "pl" ? "Zezwól" : "Allow",
                  default: true,
                },
              },
              required: ["confirm"],
            },
          },
          { timeout: Math.max(10000, remainingMs()) },
        );
        return answer.action === "accept" && answer.content?.confirm === true;
      } catch {
        // No answer in time counts as no consent.
        return false;
      }
    },
  });

  async function resultOf(job: Job) {
    const out: Record<string, unknown> = {
      jobId: job.id,
      state: job.state,
      stage: job.stage,
      pagesDone: job.pagesDone,
      ...(job.pagesTotal === undefined ? {} : { pagesTotal: job.pagesTotal }),
      ...(job.tabs === undefined ? {} : { tabs: job.tabs }),
      ...(job.error ? { error: browserHint(job.error) } : {}),
    };
    if (job.state === "done") {
      const { report, dir } = await loadReport(root, job.reportId);
      const previousId = compared.get(job.id);
      const previous = previousId
        ? (await loadReport(root, previousId)).report
        : undefined;
      out.report = reportView(
        report,
        job.reportId,
        dir,
        lang,
        previous,
      ) satisfies ReportView;
    }
    return out;
  }

  function progress(extra: {
    _meta?: { progressToken?: string | number };
    sendNotification: (n: never) => Promise<void>;
  }) {
    const token = extra._meta?.progressToken;
    if (token === undefined) return undefined;
    let sent = 0;
    let last = "";
    return (job: Job) => {
      const key =
        job.stage +
        ":" +
        Math.floor((job.tabs ?? 0) / 10) +
        ":" +
        job.pagesDone;
      if (key === last && job.state === "running") return;
      last = key;
      void extra
        .sendNotification({
          method: "notifications/progress",
          params: {
            progressToken: token,
            progress: ++sent,
            message:
              job.stage +
              (job.tabs ? " · Tab " + job.tabs : "") +
              (job.pagesTotal ? ` · ${job.pagesDone}/${job.pagesTotal}` : ""),
          },
        } as never)
        .catch(() => {});
    };
  }

  const busy = () => {
    const active = jobs.active();
    if (active) throw new BusyError(active.id);
  };

  server.registerTool(
    "scan_page",
    {
      title: "Scan a page",
      description: descriptions.scan_page,
      inputSchema: {
        url: z
          .string()
          .min(1)
          .max(2048)
          .describe("http or https address of the page"),
        viewport,
        compareWith,
      },
      outputSchema: scanResult,
      annotations: annotations("Scan a page", true, true, true),
    },
    guard(async ({ url, viewport: view, compareWith: earlier }, extra) => {
      const started = Date.now();
      const remaining = () => ctx.waitMs - (Date.now() - started);
      await domains.ensure(url, asker(remaining), root);
      if (earlier) await loadReport(root, earlier);
      busy();
      const views = view ? [viewports[view]] : config.viewports;
      const { reportId: id, dir } = await createReportDir(root, url);
      await writeMeta(dir, {
        tool: "scan_page",
        url,
        options: view ? { viewport: view } : {},
        startedAt: new Date().toISOString(),
        version,
      });
      const job = jobs.start({
        kind: "page",
        reportId: id,
        dir,
        pagesTotal: views.length,
        timeoutMs: ctx.jobMsPerView * views.length,
        run: (signal, onProgress) =>
          scan(url, domains.configFor(views), {
            out: dir,
            signal,
            onProgress,
            judge: false,
          }),
        onUpdate: progress(extra as never),
      });
      if (earlier) compared.set(job.id, earlier);
      await jobs.wait(job, remaining(), extra.signal);
      return ok(await resultOf(job));
    }),
  );

  server.registerTool(
    "start_site_scan",
    {
      title: "Start a site scan",
      description: descriptions.start_site_scan,
      inputSchema: {
        url: z
          .string()
          .min(1)
          .max(2048)
          .describe("http or https address where the scan starts"),
        pages: z
          .union([
            z.literal("sitemap"),
            z.array(z.string().min(1).max(2048)).min(1),
          ])
          .optional()
          .describe(
            '"sitemap" or a list of addresses, at most the configured maxPages',
          ),
        journey: z
          .literal("woocommerce")
          .optional()
          .describe(
            "Replays the built-in WooCommerce journey; it changes the shop's cart",
          ),
        viewport,
        compareWith,
      },
      outputSchema: { jobId: z.string() },
      annotations: annotations("Start a site scan", false, false, true),
    },
    guard(
      async ({ url, pages, journey, viewport: view, compareWith: earlier }) => {
        const ask = asker(() => ctx.waitMs);
        await domains.ensure(url, ask, root);
        if (Array.isArray(pages)) {
          if (pages.length > config.maxPages)
            throw Error(
              `Za dużo adresów: ${pages.length}, najwyżej ${config.maxPages} / Too many addresses: ${pages.length}, at most ${config.maxPages}.`,
            );
          const seen = new Set([domains.hostOf(url)]);
          for (const page of pages) {
            const absolute = new URL(page, url).href;
            const host = domains.hostOf(absolute);
            if (!seen.has(host)) await domains.ensure(absolute, ask, root);
            seen.add(host);
          }
        }
        if (journey) await domains.confirmJourney(url, ask);
        if (earlier) await loadReport(root, earlier);
        busy();
        const views = view ? [viewports[view]] : config.viewports;
        const addresses = Array.isArray(pages)
          ? pages.length
          : pages
            ? config.maxPages
            : 1;
        const { reportId: id, dir } = await createReportDir(root, url);
        await writeMeta(dir, {
          tool: "start_site_scan",
          url,
          options: {
            ...(view ? { viewport: view } : {}),
            ...(pages ? { pages } : {}),
            ...(journey ? { journey } : {}),
          },
          startedAt: new Date().toISOString(),
          version,
        });
        const job = jobs.start({
          kind: "site",
          reportId: id,
          dir,
          pagesTotal: Array.isArray(pages)
            ? pages.length * views.length
            : !pages && !journey
              ? views.length
              : undefined,
          timeoutMs: ctx.jobMsPerView * addresses * views.length,
          run: (signal, onProgress) =>
            scan(url, domains.configFor(views), {
              out: dir,
              signal,
              onProgress,
              judge: false,
              ...(pages ? { pages } : {}),
              ...(journey ? { journey } : {}),
            }),
        });
        if (earlier) compared.set(job.id, earlier);
        return ok({ jobId: job.id });
      },
    ),
  );

  const missingJob = (id: string) =>
    Error(
      "Nie ma takiego zadania / No such job: " +
        id.slice(0, 80) +
        ". Zadania znikają po restarcie serwera, a raporty zostają: list_reports / Jobs end with the server process; reports stay: list_reports.",
    );

  server.registerTool(
    "get_scan_status",
    {
      title: "Scan status",
      description: descriptions.get_scan_status,
      inputSchema: { jobId: z.string().min(1).max(100) },
      outputSchema: scanResult,
      annotations: annotations("Scan status", true, true, false),
    },
    guard(async ({ jobId }) => {
      const job = jobs.get(jobId);
      if (!job) throw missingJob(jobId);
      return ok(await resultOf(job));
    }),
  );

  server.registerTool(
    "cancel_scan",
    {
      title: "Cancel scan",
      description: descriptions.cancel_scan,
      inputSchema: { jobId: z.string().min(1).max(100) },
      outputSchema: scanResult,
      annotations: annotations("Cancel scan", false, true, false),
    },
    guard(async ({ jobId }) => {
      const job = await jobs.cancel(jobId);
      if (!job) throw missingJob(jobId);
      return ok(await resultOf(job));
    }),
  );

  server.registerTool(
    "list_reports",
    {
      title: "List reports",
      description: descriptions.list_reports,
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("1–50, 10 by default"),
        url: z
          .string()
          .max(2048)
          .optional()
          .describe("Host or address to filter by"),
      },
      outputSchema: {
        reports: z.array(
          z.object({
            reportId: z.string(),
            url: z.string(),
            createdAt: z.string(),
            summary,
            kind: z.enum(["page", "site"]),
          }),
        ),
      },
      annotations: annotations("List reports", true, true, false),
    },
    guard(async ({ limit, url }) =>
      ok({
        reports: await listReports(root, { limit: limit ?? 10, host: url }),
      }),
    ),
  );

  server.registerTool(
    "list_findings",
    {
      title: "List findings",
      description: descriptions.list_findings,
      inputSchema: {
        reportId,
        certainty: certainty.optional(),
        ruleId: z.string().max(200).optional(),
        url: z.string().max(2048).optional().describe("Exact page address"),
        limit: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("1–50, 20 by default; larger values return 50"),
        offset: z.number().int().min(0).optional(),
      },
      outputSchema: {
        total: z.number(),
        offset: z.number(),
        items: z.array(findingItem),
        truncated: z.array(z.string()),
      },
      annotations: annotations("List findings", true, true, false),
    },
    guard(async ({ reportId: id, ...q }) => {
      const { report } = await loadReport(root, id);
      return ok(findingsPage(report, lang, q));
    }),
  );

  server.registerTool(
    "get_finding",
    {
      title: "Finding details",
      description: descriptions.get_finding,
      inputSchema: {
        reportId,
        findingId: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .describe("A finding id from scan_page or list_findings"),
        images: z
          .enum(["zoom", "both", "none"])
          .optional()
          .describe('"zoom" by default'),
      },
      outputSchema: detailSchema,
      annotations: annotations("Finding details", true, true, false),
    },
    guard(async ({ reportId: id, findingId, images }) => {
      const { report, dir } = await loadReport(root, id);
      const found = await findingDetail(
        report,
        dir,
        findingId,
        lang,
        images ?? "zoom",
      );
      return ok(
        found.detail,
        found.images.map((image) => ({ type: "image" as const, ...image })),
      );
    }),
  );

  server.registerTool(
    "get_tab_order",
    {
      title: "Tab order",
      description: descriptions.get_tab_order,
      inputSchema: {
        reportId,
        page: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Index in the report's pages, 0 by default"),
      },
      outputSchema: {
        url: z.string(),
        journeyStep: z.string().optional(),
        viewport: z.object({ width: z.number(), height: z.number() }),
        steps: z.array(
          z.object({
            name: z.string().describe(pageText),
            role: z.string(),
            selector: z.string(),
            y: z.number(),
          }),
        ),
        total: z.number(),
        truncated: z.array(z.string()),
      },
      annotations: annotations("Tab order", true, true, false),
    },
    guard(async ({ reportId: id, page }) => {
      const { report } = await loadReport(root, id);
      return ok(tabOrder(report, page ?? 0, lang));
    }),
  );

  server.registerResource(
    "agent-brief",
    new ResourceTemplate("fokus://reports/{reportId}/agent.md", {
      list: async () => ({
        resources: (await listReports(root, { limit: 20 })).map((r) => ({
          uri: `fokus://reports/${r.reportId}/agent.md`,
          name: `${r.url} (${r.createdAt})`,
          mimeType: "text/markdown",
        })),
      }),
    }),
    {
      title: "Fix list for an AI assistant",
      description:
        "agent.md of a Fokus report: problems with selectors, HTML and screenshot paths.",
      mimeType: "text/markdown",
    },
    async (uri, variables) => {
      const dir = reportDir(root, String(variables.reportId));
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/markdown",
            text: await readFile(join(dir, "agent.md"), "utf8"),
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "fix_accessibility",
    {
      title: "Fix accessibility problems",
      description:
        "Scan a page with Fokus, fix the problems in the source code and check the result.",
      argsSchema: { url: z.string().describe("Address of the page to fix") },
    },
    ({ url }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: promptText(url, lang) },
        },
      ],
    }),
  );
}
