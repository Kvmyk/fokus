import { test, expect, beforeAll, afterAll } from "bun:test";
import expected from "../fixtures/expected.json";
import { configSchema } from "../packages/core";
import { Driver } from "../packages/engine";
import { rules, attribute } from "../packages/rules";
import { walk, modals } from "../packages/interact";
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
for (const [name, wanted] of Object.entries(expected))
  test(
    name,
    async () => {
      const h = await driver.newPage({
        viewport: { width: 1280, height: 800 },
      });
      try {
        await h.goto(server.url + name + ".html");
        const first = await rules(h);
        const { findings, sequence } = await walk(h, ".fokus/tests");
        const all = [...first, ...findings, ...(await modals(h, () => false))];
        const fixes = await attribute(h, all);
        if (name === "content")
          expect(fixes.map((f) => f.after).sort()).toEqual([
            '<a href="/kontakt">Kontakt</a>',
            "<h2>Wsparcie</h2>",
          ]);
        const ids = all.map((f) => f.ruleId);
        if (name === "layout")
          expect(
            first.find((f) => f.ruleId === "axe:image-alt")?.sourceRef,
          ).toBe("wp:attachment:123");
        if (name === "good") {
          expect(sequence[0].name).toBe("Podgląd");
          expect(all.filter((f) => f.certainty !== "needs-review")).toEqual([]);
        }
        expect(ids).toEqual(expect.arrayContaining(wanted));
      } finally {
        await h.close();
      }
    },
    30000,
  );
