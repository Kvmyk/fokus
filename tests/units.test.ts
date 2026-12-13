import { test, expect } from "bun:test";
import { configSchema, make, type Report } from "../packages/core";
import { blocked } from "../packages/journeys";
import { parseJson } from "../packages/judge";
import { hosts, explain } from "../packages/desktop/server";
import { count, renderReport, pictured } from "../packages/report/html";
import { mkdir, writeFile } from "node:fs/promises";
import { summarize, agentBrief } from "../packages/report";

const c = configSchema.parse({ domains: ["store.example"] });

test("blocked phrases match word starts only", () => {
  for (const name of [
    "Pay now",
    "PayPal",
    "Zamawiam i płacę",
    "#place_order",
    "wc-block-components-checkout-place-order-button",
    "/checkout/order-pay/12",
  ])
    expect(blocked(name, c)).toBe(true);
  for (const name of ["Display options", "Repay calculator", "replay"])
    expect(blocked(name, c)).toBe(false);
  const custom = configSchema.parse({
    domains: ["store.example"],
    blockedNames: ["Zamów (szybko)"],
  });
  expect(blocked("ZAMÓW (SZYBKO)", custom)).toBe(true);
});

test("model replies wrapped in prose or code fences are parsed", () => {
  expect(parseJson('```json\n{"problem":false}\n```')).toEqual({
    problem: false,
  });
  expect(parseJson('Odpowiedź: {"a":1} koniec')).toEqual({ a: 1 });
  expect(() => parseJson("brak")).toThrow();
});

test("desktop scans the www variant and explains failures", () => {
  expect(hosts(new URL("https://sklep.pl/produkt"))).toEqual([
    "sklep.pl",
    "www.sklep.pl",
  ]);
  expect(hosts(new URL("https://www.sklep.pl:8443/"))).toEqual([
    "www.sklep.pl:8443",
    "sklep.pl:8443",
  ]);
  expect(hosts(new URL("http://localhost:8080/"))).toEqual(["localhost:8080"]);
  expect(hosts(new URL("http://127.0.0.1:9/"))).toEqual(["127.0.0.1:9"]);
  expect(
    explain(
      "https://a.pl/ · Error: Redirect to a host outside the allowed list: sklep.myshopify.com",
    ),
  ).toContain("sklep.myshopify.com");
  expect(explain("Error: HTTP 404 https://a.pl/")).toContain("404");
  expect(explain("page.goto: net::ERR_NAME_NOT_RESOLVED")).toContain("domeny");
});

test("Polish plural forms in report counts", () => {
  const forms: [string, string, string] = ["strona", "strony", "stron"];
  expect(
    [1, 2, 4, 5, 12, 22, 25, 112].map((n) =>
      count(n, "pl", forms, ["page", "pages"]),
    ),
  ).toEqual([
    "1 strona",
    "2 strony",
    "4 strony",
    "5 stron",
    "12 stron",
    "22 strony",
    "25 stron",
    "112 stron",
  ]);
  expect(count(1, "en", forms, ["page", "pages"])).toBe("1 page");
});

test("agent brief lists each problem with its place, code and screenshots", () => {
  const image = make(
    "https://sklep.example/produkt/koszulka/",
    "axe:image-alt",
    "main > img",
    ["1.1.1"],
    "confirmed",
    ["Obraz bez tekstu alternatywnego.", "Image without alternative text."],
    {
      evidence: {
        html: '<img src="a.jpg" title="jan@example.com">',
        overview: "shots/ab-0.jpg",
        zoom: "shots/ab-0-zoom.jpg",
      },
    },
  );
  const links = Array.from({ length: 25 }, (_, i) =>
    make(
      "https://sklep.example/strona-" + i + "/",
      "kbd:focus-visible",
      "#menu a",
      ["2.4.7"],
      "likely",
      ["Brak widocznego fokusu.", "No visible focus."],
    ),
  );
  const report = summarize({
    schemaVersion: "1.0",
    pages: [],
    findings: [...links, image],
    fixes: [],
    warnings: [],
    summary: { confirmed: 0, likely: 0, "needs-review": 0, untested: [] },
  } satisfies Report);
  const pl = agentBrief(report, "pl");
  expect(pl).toContain("main > img");
  expect(pl).toContain("shots/ab-0-zoom.jpg");
  expect(pl).toContain("[email]");
  expect(pl).not.toContain("jan@example.com");
  expect(pl).toContain("nakład");
  // Detected problems come first.
  expect(pl).toContain("### 1. Obraz bez opisu");
  expect(pl.indexOf("## Wykryte problemy (1 miejsce)")).toBeLessThan(
    pl.indexOf("## Prawdopodobne problemy (25 miejsc)"),
  );
  // Long groups are cut. The full list stays in report.json.
  expect(pl).toContain("/strona-19/");
  expect(pl).not.toContain("/strona-20/");
  expect(pl).toContain("report.json");
  const en = agentBrief(report, "en");
  expect(en).toContain("overlay");
  expect(en).toContain("Image missing a description");
});

test("report shows the marked page next to keyboard evidence, for the first places only", async () => {
  const out = ".fokus/units-report";
  await mkdir(out + "/shots", { recursive: true });
  await mkdir(out + "/focus", { recursive: true });
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const findings = Array.from({ length: pictured + 2 }, (_, i) => {
    const name = "ab12-" + i;
    return make(
      "https://sklep.example/" + i + "/",
      "kbd:focus-visible",
      "#menu a",
      ["2.4.7"],
      "likely",
      ["Brak widocznego fokusu.", "No visible focus."],
      {
        evidence: {
          screenshot: "focus/" + name + ".png",
          overview: "shots/" + name + ".jpg",
          zoom: "shots/" + name + "-zoom.jpg",
        },
      },
    );
  });
  for (const f of findings) {
    await writeFile(out + "/" + f.evidence.screenshot, png);
    await writeFile(out + "/" + f.evidence.screenshot + ".before.png", png);
    await writeFile(out + "/" + f.evidence.overview, png);
    await writeFile(out + "/" + f.evidence.zoom, png);
  }
  const html = await renderReport(
    summarize({
      schemaVersion: "1.0",
      pages: [],
      findings,
      fixes: [],
      warnings: [],
      summary: { confirmed: 0, likely: 0, "needs-review": 0, untested: [] },
    }),
    out,
    "pl",
  );
  expect(html.match(/<figure class="overview">/g)?.length).toBe(pictured);
  expect(html.match(/Bez zaznaczenia/g)?.length).toBe(findings.length);
  // The focus pair already shows the element, so no separate close-up.
  expect(html).not.toContain('class="zoom"');
});
