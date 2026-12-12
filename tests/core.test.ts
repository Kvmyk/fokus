import { test, expect } from "bun:test";
import {
  configSchema,
  allowed,
  make,
  propose,
  reportSchema,
  wcagAA,
} from "../packages/core";
import { summarize, diff } from "../packages/report";
import { journey } from "../packages/journeys";

const issue = make(
  "https://store.example/",
  "axe:image-alt",
  "#hero",
  ["1.1.1"],
  "confirmed",
  ["Opis", "Description"],
);
const result = summarize({
  schemaVersion: "1.0",
  findings: [issue, { ...issue, certainty: "needs-review" }],
  pages: [],
  warnings: [],
  fixes: [],
  summary: { confirmed: 0, likely: 0, "needs-review": 0, untested: [] },
});
test("stable ids, standards, coverage and diff", () => {
  expect(new Set(wcagAA).size).toBe(55);
  expect(issue.en301549).toEqual(["9.1.1.1"]);
  expect(result.summary.confirmed).toBe(1);
  expect(result.summary.untested).toContain("3.3.8");
  expect(result.summary.untested).not.toContain("1.1.1");
  expect(diff(result, { ...result, findings: [] }).resolved[0].id).toBe(
    issue.id,
  );
  expect(
    reportSchema.safeParse({
      ...result,
      findings: [{ ...issue, layer: "judge" }],
    }).success,
  ).toBe(false);
});
test("exact domains and read-only routes", () => {
  const c = configSchema.parse({ domains: ["store.example"] });
  for (const url of [
    "https://store.example.attack/",
    "file:///tmp/test",
    "https://user@store.example",
    "https://store.example:8080",
  ])
    expect(() => allowed(url, c)).toThrow();
  for (const path of [
    "my-account/orders",
    "cart/",
    "checkout",
    "kasa",
    "koszyk",
    "moje-konto/",
  ]) {
    const f = { ...issue, url: issue.url + path, sourceRef: "wp:attachment:1" };
    expect(
      propose(f, "alt-text", "_wp_attachment_image_alt", "", "alt", "judge"),
    ).toBeUndefined();
  }
  expect(
    journey.safeParse([{ action: "evaluate", code: "alert()" }]).success,
  ).toBe(false);
});
