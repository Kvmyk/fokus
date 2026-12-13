import { existsSync, statSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { reportSchema, type Report } from "../core";
import pkg from "../../package.json" with { type: "json" };

export const version = pkg.version;

/** How a report was made. Written next to report.json by the MCP server only. */
export type ScanMeta = {
  tool: "scan_page" | "start_site_scan";
  url: string;
  options: {
    viewport?: "desktop" | "mobile";
    pages?: "sitemap" | string[];
    journey?: "woocommerce";
  };
  startedAt: string;
  version: string;
};
export type Summary = {
  confirmed: number;
  likely: number;
  needsReview: number;
};
export type ReportEntry = {
  reportId: string;
  url: string;
  createdAt: string;
  summary: Summary;
  kind: "page" | "site";
};

/** A report that cannot be read. The message names the tool that helps next. */
export class ReportError extends Error {}

const validId = /^[0-9A-Za-z._-]{1,120}$/;

export function summaryOf(r: Report): Summary {
  return {
    confirmed: r.summary.confirmed,
    likely: r.summary.likely,
    needsReview: r.summary["needs-review"],
  };
}

/** A new folder named like the panel's: date, host and a random suffix. */
export async function createReportDir(root: string, url: string) {
  const site = new URL(url).host.replace(/[^a-z0-9.-]/gi, "_").slice(0, 55);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, stamp + "-" + site + "-"));
  return { reportId: basename(dir), dir };
}

export const writeMeta = (dir: string, meta: ScanMeta) =>
  writeFile(join(dir, "scan.json"), JSON.stringify(meta, null, 2));

/** The folder of one report. Ids never reach outside the reports folder. */
export function reportDir(root: string, reportId: string) {
  const dir = join(root, reportId);
  if (
    !validId.test(reportId) ||
    reportId === "." ||
    reportId === ".." ||
    dirname(resolve(dir)) !== resolve(root)
  )
    throw new ReportError(
      "Niepoprawny identyfikator raportu / Invalid report id: " +
        JSON.stringify(reportId).slice(0, 140) +
        ". Identyfikatory podaje list_reports / list_reports gives valid ids.",
    );
  if (!existsSync(dir) || !statSync(dir).isDirectory())
    throw new ReportError(
      "Nie ma takiego raportu / No such report: " +
        reportId +
        ". Sprawdź list_reports / Check list_reports.",
    );
  return dir;
}

async function readMeta(dir: string): Promise<ScanMeta | undefined> {
  try {
    return JSON.parse(await readFile(join(dir, "scan.json"), "utf8"));
  } catch {
    return undefined;
  }
}
async function readReport(dir: string) {
  try {
    return reportSchema.parse(
      JSON.parse(await readFile(join(dir, "report.json"), "utf8")),
    );
  } catch {
    return undefined;
  }
}

export async function loadReport(root: string, reportId: string) {
  const dir = reportDir(root, reportId);
  const report = await readReport(dir);
  if (!report)
    throw new ReportError(
      "Raport jest niepełny albo uszkodzony / The report is incomplete or damaged: " +
        reportId +
        ". Wybierz inny w list_reports / Pick another one with list_reports.",
    );
  return { dir, report, meta: await readMeta(dir) };
}

const hostOf = (value: string) => {
  try {
    return (value.includes("://") ? new URL(value).host : value).toLowerCase();
  } catch {
    return value.toLowerCase();
  }
};

/** Recent reports, newest first. Folders without a readable report.json are skipped. */
export async function listReports(
  root: string,
  opts: { limit: number; host?: string },
): Promise<ReportEntry[]> {
  const names = await readdir(root).catch(() => [] as string[]);
  const wanted = opts.host ? hostOf(opts.host) : undefined;
  const entries: ReportEntry[] = [];
  // Folder names start with the date, so reading them in reverse order stops early.
  for (const reportId of names
    .filter((n) => validId.test(n))
    .sort()
    .reverse()) {
    if (entries.length >= opts.limit) break;
    const dir = join(root, reportId);
    const report = await readReport(dir);
    if (!report) continue;
    const meta = await readMeta(dir);
    const url =
      meta?.url ?? report.pages[0]?.url ?? report.findings[0]?.url ?? "";
    if (wanted && hostOf(url) !== wanted) continue;
    const kind = meta
      ? meta.tool === "scan_page"
        ? "page"
        : "site"
      : new Set(report.pages.map((p) => p.url)).size > 1 ||
          report.pages.some((p) => p.journeyStep)
        ? "site"
        : "page";
    entries.push({
      reportId,
      url,
      createdAt: meta?.startedAt ?? (await stat(dir)).mtime.toISOString(),
      summary: summaryOf(report),
      kind,
    });
  }
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
