import { test, expect, beforeAll } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { make, type Report } from "../packages/core";
import { summarize } from "../packages/report";
import {
  createReportDir,
  listReports,
  loadReport,
  reportDir,
  ReportError,
  writeMeta,
} from "../packages/mcp/reports";

const base = ".fokus/mcp-reports";
beforeAll(() => rm(base, { recursive: true, force: true }));

function report(url: string, pageUrls = [url]): Report {
  return summarize({
    schemaVersion: "1.0",
    pages: pageUrls.map((u) => ({
      url: u,
      viewport: { width: 1280, height: 800 },
      focusSequence: [],
    })),
    findings: [
      make(url, "axe:image-alt", "img", ["1.1.1"], "confirmed", ["A", "B"]),
    ],
    fixes: [],
    warnings: [],
    summary: { confirmed: 0, likely: 0, "needs-review": 0, untested: [] },
  });
}
const save = (dir: string, r: Report) =>
  writeFile(join(dir, "report.json"), JSON.stringify(r));

test("report ids cannot leave the reports folder", async () => {
  const root = join(base, "ids");
  await mkdir(join(root, "real"), { recursive: true });
  for (const id of [
    "",
    ".",
    "..",
    "..\\..",
    "a/b",
    "a\\b",
    "C:",
    "x".repeat(121),
    "missing",
  ])
    expect(() => reportDir(root, id)).toThrow(ReportError);
  expect(reportDir(root, "real")).toBe(join(root, "real"));
});

test("new report folders are named like the panel's and listed newest first", async () => {
  const root = join(base, "list");
  const url = "http://127.0.0.1:1234/a";
  const first = await createReportDir(root, url);
  expect(first.reportId).toMatch(
    /^\d{4}(-\d{2}){5}-127\.0\.0\.1_1234-[A-Za-z0-9]{6}$/,
  );
  await writeMeta(first.dir, {
    tool: "scan_page",
    url,
    options: {},
    startedAt: "2026-12-13T10:00:00.000Z",
    version: "0.1.0",
  });
  await save(first.dir, report(url));
  const second = await createReportDir(root, url);
  await writeMeta(second.dir, {
    tool: "start_site_scan",
    url,
    options: { pages: "sitemap" },
    startedAt: "2026-12-13T11:00:00.000Z",
    version: "0.1.0",
  });
  await save(second.dir, report(url, [url, url + "/b"]));

  const list = await listReports(root, { limit: 10 });
  expect(list.map((r) => r.kind)).toEqual(["site", "page"]);
  expect(list[1]).toMatchObject({
    reportId: first.reportId,
    url,
    createdAt: "2026-12-13T10:00:00.000Z",
    summary: { confirmed: 1, likely: 0, needsReview: 0 },
  });
  expect(await listReports(root, { limit: 1 })).toHaveLength(1);
  expect(await listReports(root, { limit: 10, host: "other.pl" })).toEqual([]);
  expect(
    await listReports(root, { limit: 10, host: "http://127.0.0.1:1234/x" }),
  ).toHaveLength(2);
  const loaded = await loadReport(root, first.reportId);
  expect(loaded.meta?.tool).toBe("scan_page");
  expect(loaded.report.findings).toHaveLength(1);
  expect(await listReports(join(base, "none"), { limit: 5 })).toEqual([]);
});

test("panel reports without scan.json are listed; unfinished folders are skipped", async () => {
  const root = join(base, "panel");
  const panelId = "2026-12-13-09-00-00-sklep.pl-AbC123";
  const unfinishedId = "2026-12-13-23-59-59-sklep.pl-XyZ789";
  await mkdir(join(root, panelId), { recursive: true });
  await mkdir(join(root, unfinishedId), { recursive: true });
  await save(join(root, panelId), report("https://sklep.pl/"));
  const list = await listReports(root, { limit: 10 });
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({
    reportId: panelId,
    url: "https://sklep.pl/",
    kind: "page",
  });
  await expect(loadReport(root, unfinishedId)).rejects.toThrow(/list_reports/);
  await expect(loadReport(root, "2026-nope")).rejects.toThrow(ReportError);
});
