import { test, expect, beforeAll } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { make, type Finding, type Report } from "../packages/core";
import { summarize } from "../packages/report";
import {
  diffView,
  findingDetail,
  findingsPage,
  reportView,
  tabOrder,
} from "../packages/mcp/views";

const site = "https://sklep.pl/";
const dir = ".fokus/mcp-views";
beforeAll(async () => {
  await rm(dir, { recursive: true, force: true });
  await mkdir(join(dir, "shots"), { recursive: true });
  await writeFile(
    join(dir, "shots", "ab-1-zoom.jpg"),
    new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
  );
});

const element = (i: number) => ({
  selector: "#e" + i,
  role: "link",
  name: "Link " + i,
  rect: { x: 0, y: i * 10, width: 10, height: 10 },
});
function report(findings: Finding[], pages = [site], steps = 0): Report {
  return summarize({
    schemaVersion: "1.0",
    pages: pages.map((url) => ({
      url,
      viewport: { width: 1280, height: 800 },
      focusSequence: Array.from({ length: steps }, (_, i) => element(i)),
    })),
    findings,
    fixes: [],
    warnings: [],
    summary: { confirmed: 0, likely: 0, "needs-review": 0, untested: [] },
  });
}
const finding = (
  rule: string,
  selector: string,
  certainty: Finding["certainty"] = "likely",
  url = site,
  extra: Partial<Finding> = {},
) => make(url, rule, selector, ["1.1.1"], certainty, ["Opis", "Text"], extra);

test("report view keeps the 15 most important groups and 5 ids each", () => {
  const findings = [
    finding("axe:image-alt", "img", "confirmed"),
    ...Array.from({ length: 8 }, (_, i) => finding("axe:link-name", "a" + i)),
    ...Array.from({ length: 20 }, (_, i) => finding("axe:rule-" + i, "p")),
  ];
  const v = reportView(report(findings), "id", dir, "pl");
  expect(v.groups).toHaveLength(15);
  expect(v.groups[0]).toMatchObject({
    ruleId: "axe:image-alt",
    certainty: "confirmed",
  });
  const big = v.groups.find((g) => g.count === 8)!;
  expect(big.findingIds).toHaveLength(5);
  expect(v.summary).toEqual({ confirmed: 1, likely: 28, needsReview: 0 });
  expect(v.truncated.join(" ")).toContain("Pokazano 15 z 22");
  expect(v.files.agent.endsWith("agent.md")).toBe(true);
  expect(
    reportView(report(findings), "id", dir, "en").truncated.join(" "),
  ).toContain("Showing 15 of 22");
});

test("findings page through with a cap of 50", () => {
  const r = report(
    Array.from({ length: 60 }, (_, i) =>
      finding("axe:x" + (i % 3), "#f" + i, i < 20 ? "needs-review" : "likely"),
    ),
  );
  expect(findingsPage(r, "pl", {}).items).toHaveLength(20);
  expect(findingsPage(r, "pl", { limit: 80 }).items).toHaveLength(50);
  const later = findingsPage(r, "pl", { offset: 40 });
  expect(later).toMatchObject({ total: 60, offset: 40 });
  expect(later.items).toHaveLength(20);
  const likely = findingsPage(r, "pl", { certainty: "likely", limit: 50 });
  expect(likely.total).toBe(40);
  expect(likely.items.every((i) => i.certainty === "likely")).toBe(true);
  expect(findingsPage(r, "pl", { url: "https://other.pl/" }).total).toBe(0);
  expect(findingsPage(r, "pl", {}).truncated.join(" ")).toContain(
    "Pokazano 20 z 60",
  );
});

test("finding detail trims, redacts and returns only scanner images", async () => {
  const f = finding("axe:link-name", "#a", "confirmed", site, {
    evidence: {
      html: "<a href='mailto:jan@example.com'>" + "x".repeat(5000) + "</a>",
      zoom: "shots/ab-1-zoom.jpg",
      focusSequence: Array.from({ length: 30 }, (_, i) => element(i)),
    },
  });
  const evil = finding("axe:image-alt", "#b", "likely", site, {
    evidence: { zoom: "../../secret.jpg", overview: "shots/../../x.jpg" },
  });
  const r = report([f, evil]);
  const { detail, images } = await findingDetail(r, dir, f.id, "pl", "zoom");
  expect(detail.html!.length).toBeLessThanOrEqual(2001);
  expect(detail.html).not.toContain("jan@example.com");
  expect(detail.tabOrder).toHaveLength(20);
  expect(detail.truncated.length).toBe(2);
  expect(images).toHaveLength(1);
  expect(images[0].mimeType).toBe("image/jpeg");
  expect(detail.files).toHaveLength(1);
  expect((await findingDetail(r, dir, f.id, "pl", "none")).images).toEqual([]);
  expect((await findingDetail(r, dir, evil.id, "pl", "both")).images).toEqual(
    [],
  );
  await expect(
    findingDetail(r, dir, "0".repeat(64), "pl", "zoom"),
  ).rejects.toThrow("list_reports");
});

test("tab order stops at 100 steps", () => {
  const r = report([], [site], 150);
  const order = tabOrder(r, 0);
  expect(order).toMatchObject({ url: site, total: 150 });
  expect(order.steps).toHaveLength(100);
  expect(order.steps[1]).toEqual({
    name: "Link 1",
    role: "link",
    selector: "#e1",
    y: 10,
  });
  expect(order.truncated).toHaveLength(1);
  expect(() => tabOrder(r, 3)).toThrow();
});

test("diff compares only pages scanned in both runs and caps lists at 30", () => {
  const a = site + "a";
  const b = site + "b";
  const old = report(
    [
      ...Array.from({ length: 40 }, (_, i) =>
        finding("axe:image-alt", "#i" + i, "likely", a),
      ),
      finding("axe:image-alt", "#other", "likely", b),
      finding("axe:link-name", "#kept", "likely", a),
    ],
    [a, b],
  );
  const current = report(
    [
      finding("axe:link-name", "#kept", "likely", a),
      finding("axe:link-name", "#new", "likely", a),
    ],
    [a],
  );
  const d = diffView(old, current, "pl");
  expect(d.resolved).toHaveLength(30);
  expect(d.resolved.some((i) => i.url === b)).toBe(false);
  expect(d.new.map((i) => i.selector)).toEqual(["#new"]);
  expect(d.unchanged).toBe(1);
  expect(d.note).toContain("selektora");
  expect(d.truncated.join(" ")).toContain("1 z 2");
  expect(d.truncated.join(" ")).toContain("Pokazano 30 z 40");
});
