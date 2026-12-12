import { chromium } from "playwright-core";
import axe from "axe-core";
import { configSchema } from "../packages/core";
import { scan } from "../packages/cli/scan";
import assert from "node:assert/strict";
import { resolve } from "node:path";

const base = "http://127.0.0.1:18764";
const browser = await chromium.launch({
  executablePath: process.env.FOKUS_BROWSER,
});
const page = await browser.newPage();
const out = ".fokus/wp";
const config = configSchema.parse({
  domains: ["127.0.0.1:18764"],
  requestsPerSecond: 100,
  maxTabs: 3,
});
page.setDefaultTimeout(15000);
await page.route("**/*", (route) =>
  route
    .request()
    .url()
    .startsWith(base + "/")
    ? route.continue()
    : route.abort(),
);
async function product() {
  await page.goto(base + "/wp-admin/admin.php?page=fokus");
  await page.getByText("Create a single-use token", { exact: false }).click();
  const key = await page.locator(".wrap p[role=status]").innerText();
  assert.match(key, /^[a-f0-9]{64}$/);
  process.env.FOKUS_TOKEN = key;
  const report = await scan(base + "/product/fokus-1/", config, { out });
  delete process.env.FOKUS_TOKEN;
  console.log(report.warnings, report.fixes);
  assert.equal(report.pages.length, 1);
  return report;
}
try {
  await page.goto(base + "/wp-login.php");
  await page.locator("#user_login").fill("fokus");
  await page.locator("#user_pass").fill("local-test-only");
  await page.locator("#wp-submit").click();
  const before = await product();
  const index = before.fixes.findIndex((f) => f.kind === "heading-level");
  assert(index >= 0);
  await page
    .locator("input[type=file]")
    .setInputFiles(resolve(out, "report.json"));
  await page.getByRole("button", { name: "Import report" }).click();
  await page.locator("button[name=one]").first().waitFor();
  await page.evaluate(axe.source);
  const violations = await page.evaluate(async () => {
    const results = await window.axe.run("#fokus-panel", {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return results.violations.map((r) => [r.id, r.nodes[0].html]);
  });
  assert.deepEqual(violations, []);
  await page.locator('button[name=one][value="' + index + '"]').click();
  await page.locator(".wrap p[role=status]").waitFor();
  try {
    const after = await product();
    assert(!after.findings.some((f) => f.id === before.fixes[index].findingId));
    console.log("scan → import → approval → rescan OK");
  } finally {
    await page.locator("button[name=undo]").first().click();
    await page.locator(".wrap p[role=status]").waitFor();
    console.log("undo OK");
  }
} catch (e) {
  console.error(
    page.url(),
    await page
      .locator("#wpbody-content .wrap")
      .first()
      .getAttribute("id", { timeout: 1000 })
      .catch(() => "missing"),
    await page.locator(".wrap [role=alert]").allTextContents(),
  );
  throw e;
} finally {
  await browser.close();
}
