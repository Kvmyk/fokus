import { test, expect } from "bun:test";
import { make, type Finding } from "../packages/core";
import { renderReport } from "../packages/report/html";
import { summarize } from "../packages/report";
import { chromium } from "playwright-core";
import axe from "axe-core";

const url = "https://store.example/";
function report(findings: Finding[], warnings: string[] = []) {
  return summarize({
    schemaVersion: "1.0",
    pages: [{ url, viewport: { width: 1280, height: 800 }, focusSequence: [] }],
    summary: { confirmed: 0, likely: 0, "needs-review": 0, untested: [] },
    findings,
    fixes: [],
    warnings,
  });
}
test("a partial scan is not presented as a clean scan", async () => {
  const complete = await renderReport(report([]), ".", "pl");
  expect(complete).toContain("Nie wykryto problemów automatycznie");
  const incomplete = await renderReport(
    report([], ["Test <script>"]),
    ".",
    "pl",
  );
  expect(incomplete).toContain("Skan niepełny");
  expect(incomplete).not.toContain("Nie wykryto problemów automatycznie");
  expect(incomplete).toContain("&lt;script&gt;");
});
test("group by rule and certainty, preserving all locations and technical evidence", async () => {
  const example = (sel: string, certainty: Finding["certainty"]) =>
    make(
      url,
      "axe:color-contrast",
      sel,
      ["1.4.3"],
      certainty,
      ["Kontrast", "Contrast"],
      {
        evidence: {
          html: "<span>Przykład</span>",
          note: "Element has insufficient color contrast of 2.84 (foreground color: #999999). Expected contrast ratio of 4.5:1",
        },
      },
    );
  const data = report([
    example("#one", "confirmed"),
    example("#two", "confirmed"),
    example("#check", "needs-review"),
  ]);
  const en = await renderReport(data, ".", "en");
  expect(en).toContain("Text has low contrast");
  expect(en).toContain("Contrast needs a manual check");
  const browser = await chromium.launch({
    executablePath: process.env.FOKUS_BROWSER,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 740 },
    });
    await page.setContent(await renderReport(data, ".", "pl"));
    expect(await page.locator("#confirmed .box").count()).toBe(1);
    expect(await page.locator("#needs-review .box").count()).toBe(1);
    expect(await page.locator(".location").count()).toBe(3);
    expect(
      await page.locator("#confirmed .ratio").first().innerText(),
    ).toContain("2,84:1");
    const more = page.locator(".more>summary");
    await more.focus();
    await page.keyboard.press("Enter");
    expect(await page.locator("#confirmed .location").last().isVisible()).toBe(
      true,
    );
    await page.evaluate(() =>
      document.querySelectorAll("details").forEach((d) => (d.open = true)),
    );
    expect(await page.locator("body").innerText()).toContain("#two");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await page.evaluate(axe.source);
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => [v.id, v.nodes[0].html]),
    );
    expect(violations).toEqual([]);
  } finally {
    await browser.close();
  }
}, 15000);
