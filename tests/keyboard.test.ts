import { test, expect, beforeAll, afterAll } from "bun:test";
import { configSchema } from "../packages/core";
import { Driver } from "../packages/engine";
import { walk } from "../packages/interact";

// Pages that follow common, correct patterns. None of them may produce keyboard findings.
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    const name = new URL(req.url).pathname.slice(1);
    if (!/^[a-z]+\.html$/.test(name)) return new Response("", { status: 404 });
    return new Response(Bun.file("fixtures/" + name));
  },
});
let driver: Driver;
beforeAll(async () => {
  driver = await Driver.launch(
    configSchema.parse({ domains: [server.url.host] }),
    server.url.href,
  );
});
afterAll(async () => {
  server.stop(true);
  await driver?.close();
});
async function tab(name: string) {
  const h = await driver.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await h.goto(server.url + name + ".html");
    return await walk(h, ".fokus/tests");
  } finally {
    await h.close();
  }
}
const keyboard = (r: Awaited<ReturnType<typeof tab>>) =>
  r.findings
    .filter((f) => f.layer === "interact" && f.ruleId !== "kbd:focus-visible")
    .map((f) => f.ruleId + " " + f.selector);

test("focus moving through an embedded frame is not a trap", async () => {
  const r = await tab("frame");
  expect(keyboard(r)).toEqual([]);
  expect(r.sequence.map((e) => e.name)).toContain("Po");
}, 30000);

test("radio groups and tabs with roving tabindex keep one Tab stop", async () => {
  const r = await tab("radio");
  expect(keyboard(r)).toEqual([]);
}, 30000);

test("controls inside a shadow root are followed one by one", async () => {
  const r = await tab("shadow");
  expect(keyboard(r)).toEqual([]);
  const inner = r.sequence.filter((e) => e.selector.includes(" >>> "));
  expect(new Set(inner.map((e) => e.selector)).size).toBe(5);
  expect(r.findings.filter((f) => f.ruleId === "kbd:focus-visible")).toEqual(
    [],
  );
}, 30000);

test("moving down a long page is not reported as a backward jump", async () => {
  const r = await tab("long");
  expect(keyboard(r)).toEqual([]);
  expect(r.sequence.length).toBe(24);
}, 30000);
