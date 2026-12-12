import { Driver } from "../packages/engine";
import { configSchema } from "../packages/core";
import { woo, replay, journey } from "../packages/journeys";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:18764/";
const steps = process.argv[3]
  ? journey.parse(await Bun.file(process.argv[3]).json())
  : woo;
const driver = await Driver.launch(
  configSchema.parse({ domains: [new URL(base).host], requestsPerSecond: 100 }),
  base,
);
try {
  for (let i = 1; i <= Number(process.argv[2] ?? 10); i++) {
    const h = await driver.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await replay(h, base, steps, async (label) => {
        if (i === 1) console.log(label, h.page.url());
      });
      assert.match(h.page.url(), /checkout/);
      console.log("OK", i);
    } catch (e) {
      console.log(
        h.page.url(),
        (await h.page.locator("body").innerText()).slice(0, 800),
      );
      throw e;
    } finally {
      await h.close();
    }
  }
} finally {
  await driver.close();
}
