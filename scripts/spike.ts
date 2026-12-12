import { chromium } from "playwright-core";
import axe from "axe-core";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.FOKUS_BROWSER,
});
try {
  await Promise.all(
    ["good", "layout", "keyboard"].map(async (name) => {
      const page = await browser.newPage();
      await page.setContent(readFileSync("fixtures/" + name + ".html", "utf8"));
      await page.keyboard.press("Tab");
      assert.equal(
        await page.evaluate(() => document.activeElement?.tagName),
        "BUTTON",
      );
      const cdp = await page.context().newCDPSession(page);
      const tree = await cdp.send("Accessibility.getFullAXTree");
      assert(tree.nodes.some((n) => n.role?.value === "button"));
      await page.evaluate(axe.source);
      const violations = await page.evaluate(async () =>
        (await window.axe.run()).violations.map((v) => v.id),
      );
      console.log(
        name,
        tree.nodes.length,
        (await page.screenshot()).length,
        violations,
      );
    }),
  );
} finally {
  await browser.close();
}
