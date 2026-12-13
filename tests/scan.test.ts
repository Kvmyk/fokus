import { test, expect, afterAll } from "bun:test";
import axe from "axe-core";
import { configSchema, allowed, reportSchema, hash } from "../packages/core";
import { scan, pages } from "../packages/cli/scan";
import { Provider, assess, redact } from "../packages/judge";
import { diff } from "../packages/report";
import { blocked, record, execute } from "../packages/journeys";
import { Driver } from "../packages/engine";

let calls = 0;
const result = {
  problem: true,
  certainty: "likely",
  pl: "Opis",
  en: "Text",
  suggestion: "Czerwony kwadrat",
};
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/v1") {
      calls++;
      return Response.json({
        choices: [{ message: { content: JSON.stringify(result) } }],
      });
    }
    if (path === "/api/chat")
      return Response.json({
        message: {
          content: JSON.stringify({ problem: true, description: "Koło" }),
        },
      });
    if (path === "/anthropic")
      return Response.json({ content: [{ text: "ok" }] });
    if (path === "/sitemap.xml")
      return new Response(
        "<urlset><url><loc>/layout.html</loc></url><url><loc>/good.html</loc></url></urlset>",
      );
    if (path === "/pay")
      return new Response('<button aria-label="Place order">OK</button>', {
        headers: { "content-type": "text/html" },
      });
    if (path === "/redirect")
      return Response.redirect("https://invalid.example/");
    return new Response(Bun.file("fixtures/" + path.slice(1)));
  },
});
afterAll(() => server.stop(true));
const base = server.url.href;
const c = configSchema.parse({
  domains: [server.url.host],
  judge: { endpoint: base + "v1", model: "test-" + server.port },
});
const out = ".fokus/scan";
test("native Ollama image assessment stays reviewable", async () => {
  const provider = new Provider({
    ...c.judge!,
    provider: "ollama",
    endpoint: base + "api/chat",
  });
  const response = await assess(
    provider,
    "native-" + server.port,
    JSON.stringify({ task: "alt-meaningful", html: '<img alt="Kwadrat">' }),
    [],
  );
  expect(response).toMatchObject({
    problem: true,
    certainty: "needs-review",
    suggestion: "Koło",
  });
});
test("scan, judge, cache, diff, schema and reports", async () => {
  const urls = await pages(base, c, "sitemap", async () => {});
  expect(urls.length).toBe(2);
  const r = await scan(urls[0], c, { out });
  expect(r.warnings).toEqual([]);
  expect(calls).toBe(0);
  const ai = await scan(urls[0], c, { out, judge: true });
  expect(ai.warnings).toEqual([]);
  expect(ai.fixes[0].target.ref).toBe("wp:attachment:123");
  expect(ai.fixes[0].producedBy).toBe("judge");
  expect(diff(r, ai).new.length).toBeGreaterThan(0);
  expect(
    reportSchema.parse(await Bun.file(out + "/report.json").json()),
  ).toEqual(ai);
  expect((await Bun.file(out + "/report.sarif").json()).version).toBe("2.1.0");
  for (const name of ["report", "declaration-pl", "declaration-en"])
    expect(await Bun.file(out + "/" + name + ".html").text()).toContain(
      "<main>",
    );
  const marked = ai.findings.find((f) => f.evidence.zoom);
  expect(marked?.evidence.overview).toBeDefined();
  expect(await Bun.file(out + "/report.html").text()).toContain(
    "data:image/jpeg;base64,",
  );
  const brief = await Bun.file(out + "/agent.md").text();
  expect(brief).toContain(marked!.selector);
  expect(brief).toContain(marked!.evidence.zoom!);
  const driver = await Driver.launch(c, base);
  try {
    const h = await driver.newPage({ viewport: c.viewports[0] });
    await h.page.setContent(await Bun.file(out + "/report.html").text());
    await h.page.evaluate(axe.source);
    const reportIssues = await h.page.evaluate(async () => {
      const results = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return results.violations.map((v) => v.id);
    });
    expect(reportIssues).toEqual([]);
  } finally {
    await driver.close();
  }
  const count = calls;
  expect(count).toBeGreaterThan(0);
  await scan(urls[0], c, { out, judge: true });
  expect(calls).toBe(count);
}, 30000);

test("record, deny checkout actions and redirects", async () => {
  const driver = await Driver.launch(c, base);
  try {
    const h = await driver.newPage({ viewport: c.viewports[0] });
    const actions = [{ action: "click", index: 0 }, { action: "done" }];
    const saved = await record(h, base + "good.html", "show", {
      ask: async () => JSON.stringify(actions.shift()),
    });
    expect(saved[1]).toMatchObject({
      action: "click",
      role: "button",
      name: "Podgląd",
    });
    await h.goto(base + "pay");
    await expect(
      execute(h, { action: "click", css: "button" }, base),
    ).rejects.toThrow("Blocked");
    await expect(h.goto(base + "redirect")).rejects.toThrow();
  } finally {
    await driver.close();
  }
}, 15000);

test("journey validates form", async () => {
  const file = ".fokus/journey.json";
  await Bun.write(
    file,
    JSON.stringify([
      { action: "goto", url: "/form.html" },
      { action: "validate", css: "#news" },
    ]),
  );
  const r = await scan(base, c, { out, journey: file });
  expect(r.warnings).toEqual([]);
  expect(r.findings.some((f) => f.ruleId === "form:error")).toBe(true);
}, 15000);

test("guards, redaction, invalid model response and budget", async () => {
  for (const a of ["Pay now", "Zamawiam i płacę", "Kupuję", "PLACE ORDER"])
    expect(blocked(a, c)).toBe(true);
  expect(() => allowed("https://example.net", c)).toThrow();
  expect(
    redact(
      '<input value="secret"><textarea>secret</textarea> a@foo.com +48 123 456 789',
    ),
  ).not.toMatch(/secret|foo|123/);
  let n = 0;
  const mock = {
    ask: async () => {
      n++;
      return JSON.stringify({ ...result, certainty: "confirmed" });
    },
  };
  expect(await assess(mock, "fake", hash("x"), [])).toBeNull();
  expect(n).toBe(2);
  const p = new Provider({
    ...c.judge!,
    provider: "anthropic",
    endpoint: base + "anthropic",
    maxCalls: 1,
  });
  expect(await p.ask("a", "b")).toBe("ok");
  await expect(p.ask("a", "b")).rejects.toThrow("budget");
});

test("an exhausted AI budget stops assessment without filler findings", async () => {
  const limited = configSchema.parse({
    domains: [server.url.host],
    judge: {
      endpoint: base + "v1",
      model: "budget-" + server.port + "-" + Date.now(),
      maxCalls: 2,
    },
  });
  const r = await scan(base + "long.html", limited, {
    out: ".fokus/budget",
    judge: true,
  });
  expect(r.warnings.some((w) => w.includes("AI budget"))).toBe(true);
  const judged = r.findings.filter((f) => f.layer === "judge");
  expect(judged.length).toBe(2);
  expect(judged.some((f) => f.message.pl.startsWith("Brak oceny AI"))).toBe(
    false,
  );
}, 30000);
test("page list from an array stays inside the allowed hosts", async () => {
  const pause = async () => {};
  expect(
    await pages(base, c, ["/good.html", "layout.html", "/good.html"], pause),
  ).toEqual([base + "good.html", base + "layout.html"]);
  await expect(
    pages(base, c, ["https://invalid.example/"], pause),
  ).rejects.toThrow("Host blocked");
  await expect(pages(base, c, [], pause)).rejects.toThrow("Empty page list");
});
test("scan reports each visited view", async () => {
  const seen: string[] = [];
  await scan(
    base + "good.html",
    {
      ...c,
      judge: undefined,
      viewports: [
        { width: 1280, height: 800 },
        { width: 390, height: 844 },
      ],
    },
    {
      out: out + "-visited",
      pages: ["/good.html"],
      onProgress: (stage) => seen.push(stage),
    },
  );
  expect(seen.filter((stage) => stage === "visited")).toHaveLength(2);
}, 60000);
