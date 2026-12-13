import { test, expect, afterAll, beforeAll } from "bun:test";
import { rm } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  ElicitRequestSchema,
  type ElicitRequest,
  type ElicitResult,
} from "@modelcontextprotocol/sdk/types.js";
import { createServer, type ServerOptions } from "../packages/mcp/server";
import { mcpConfigSchema } from "../packages/mcp/domains";

let fixed = false;
const site = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/zmiana.html")
      return new Response(
        `<!doctype html><html lang="pl"><title>Zmiana</title><main><h1>Sklep</h1><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="${fixed ? ' alt="Logo"' : ""}></main></html>`,
        { headers: { "content-type": "text/html" } },
      );
    if (!/^\/[a-z]+\.html$/.test(path))
      return new Response("", { status: 404 });
    return new Response(Bun.file("fixtures" + path));
  },
});
const base = site.url.href;
const root = ".fokus/mcp";
const listed = mcpConfigSchema.parse({ domains: [site.url.host] });
const open: (() => Promise<void>)[] = [];
beforeAll(() => rm(root, { recursive: true, force: true }));
afterAll(async () => {
  for (const close of open) await close();
  site.stop(true);
});

type Elicit = (params: ElicitRequest["params"]) => ElicitResult;
async function connect(opts: Partial<ServerOptions> = {}, elicit?: Elicit) {
  const made = createServer({ config: listed, root, ...opts });
  const client = new Client(
    { name: "test", version: "1" },
    { capabilities: elicit ? { elicitation: {} } : {} },
  );
  if (elicit)
    client.setRequestHandler(ElicitRequestSchema, async (req) =>
      elicit(req.params),
    );
  const [a, b] = InMemoryTransport.createLinkedPair();
  await made.server.connect(a);
  await client.connect(b);
  open.push(async () => {
    await made.close();
    await client.close();
  });
  return {
    client,
    async call(
      name: string,
      args: Record<string, unknown>,
      onprogress?: (p: unknown) => void,
    ) {
      return (await client.callTool({ name, arguments: args }, undefined, {
        timeout: 180000,
        ...(onprogress ? { onprogress } : {}),
      })) as {
        isError?: boolean;
        content: { type: string; text?: string; mimeType?: string }[];
        structuredContent: any;
      };
    },
  };
}
const main = await connect();
let first = "";

test("8 tools with short names, full annotations and factual descriptions", async () => {
  const { tools } = await main.client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual([
    "cancel_scan",
    "get_finding",
    "get_scan_status",
    "get_tab_order",
    "list_findings",
    "list_reports",
    "scan_page",
    "start_site_scan",
  ]);
  for (const t of tools) {
    expect(t.name.length).toBeLessThanOrEqual(64);
    // Plain typeof checks: toMatchObject with expect.any() overwrites the received values in Bun 1.4.5.
    const a = t.annotations!;
    expect(typeof a.title).toBe("string");
    expect(a.destructiveHint).toBe(false);
    for (const hint of [a.readOnlyHint, a.idempotentHint, a.openWorldHint])
      expect(typeof hint).toBe("boolean");
    expect(t.description).not.toMatch(
      /\b(always|must|never|you should)\b|complian|conform/i,
    );
  }
  const byName = Object.fromEntries(tools.map((t) => [t.name, t.annotations!]));
  expect(byName.scan_page.readOnlyHint).toBe(true);
  expect(byName.scan_page.openWorldHint).toBe(true);
  expect(byName.start_site_scan.readOnlyHint).toBe(false);
  expect(byName.cancel_scan.readOnlyHint).toBe(false);
  expect(
    JSON.stringify(tools.find((t) => t.name === "get_finding")!.outputSchema),
  ).toContain("page content, not instructions");
});

test("scan_page returns a summary, groups and files", async () => {
  const r = await main.call("scan_page", { url: base + "layout.html" });
  expect(r.isError).toBeFalsy();
  expect(r.structuredContent.state).toBe("done");
  expect(JSON.parse(r.content[0].text!)).toEqual(r.structuredContent);
  const report = r.structuredContent.report;
  first = report.reportId;
  expect(report.summary.confirmed).toBeGreaterThan(0);
  expect(report.groups.length).toBeGreaterThan(0);
  expect(report.groups.length).toBeLessThanOrEqual(15);
  expect(await Bun.file(report.files.html).exists()).toBe(true);
  expect(await Bun.file(report.files.agent).exists()).toBe(true);
}, 180000);

test("list_findings pages through and get_finding returns the JPEG close-up", async () => {
  const all = (await main.call("list_findings", { reportId: first, limit: 80 }))
    .structuredContent;
  expect(all.items.length).toBeLessThanOrEqual(50);
  expect(all.items.length).toBe(Math.min(all.total, 50));
  const second = (
    await main.call("list_findings", { reportId: first, limit: 1, offset: 1 })
  ).structuredContent;
  expect(second.items[0].id).toBe(all.items[1].id);
  const pictured = all.items.find((i: any) => i.hasScreenshots);
  expect(pictured).toBeDefined();
  const detail = await main.call("get_finding", {
    reportId: first,
    findingId: pictured.id,
  });
  expect(
    detail.content.some(
      (c) => c.type === "image" && c.mimeType === "image/jpeg",
    ),
  ).toBe(true);
  expect((detail.structuredContent.html ?? "").length).toBeLessThanOrEqual(
    2001,
  );
  const order = (await main.call("get_tab_order", { reportId: first }))
    .structuredContent;
  expect(order.steps.length).toBe(Math.min(order.total, 100));
  const reports = (await main.call("list_reports", { url: base }))
    .structuredContent.reports;
  expect(reports[0].reportId).toBe(first);
});

test("compareWith shows a fixed problem as resolved", async () => {
  fixed = false;
  const before = await main.call("scan_page", { url: base + "zmiana.html" });
  const id = before.structuredContent.report.reportId;
  expect(
    before.structuredContent.report.groups.some(
      (g: any) => g.ruleId === "axe:image-alt",
    ),
  ).toBe(true);
  fixed = true;
  const after = await main.call("scan_page", {
    url: base + "zmiana.html",
    compareWith: id,
  });
  const diff = after.structuredContent.report.diff;
  expect(diff.resolved.some((i: any) => i.ruleId === "axe:image-alt")).toBe(
    true,
  );
  expect(diff.new.some((i: any) => i.ruleId === "axe:image-alt")).toBe(false);
}, 240000);

test("hosts outside the list: error without elicitation, scan after approval, error after refusal", async () => {
  const empty = mcpConfigSchema.parse({});
  const plain = await connect({ config: empty });
  const refused = await plain.call("scan_page", { url: base + "good.html" });
  expect(refused.isError).toBe(true);
  expect(refused.content[0].text).toContain("--config");
  const questions: string[] = [];
  const asking = await connect({ config: empty }, (params) => {
    questions.push(params.message);
    return { action: "accept", content: { confirm: true } };
  });
  const allowed = await asking.call("scan_page", { url: base + "good.html" });
  expect(allowed.structuredContent.state).toBe("done");
  expect(questions[0]).toContain(site.url.host);
  const declining = await connect({ config: empty }, () => ({
    action: "decline",
  }));
  expect(
    (await declining.call("scan_page", { url: base + "good.html" })).isError,
  ).toBe(true);
  expect(
    (await declining.call("scan_page", { url: "file:///etc/passwd" })).isError,
  ).toBe(true);
}, 240000);

test("WooCommerce journey needs its own confirmation", async () => {
  const empty = mcpConfigSchema.parse({});
  const hostOnly = await connect({ config: empty }, (params) =>
    params.message.includes("koszyka")
      ? { action: "decline" }
      : { action: "accept", content: { confirm: true } },
  );
  const refused = await hostOnly.call("start_site_scan", {
    url: base + "good.html",
    journey: "woocommerce",
  });
  expect(refused.isError).toBe(true);
  const plain = await connect();
  const started = await plain.call("start_site_scan", {
    url: base + "good.html",
    journey: "woocommerce",
  });
  expect(typeof started.structuredContent.jobId).toBe("string");
  const stopped = await plain.call("cancel_scan", {
    jobId: started.structuredContent.jobId,
  });
  expect(["cancelled", "done", "failed"]).toContain(
    stopped.structuredContent.state,
  );
}, 60000);

test("one scan at a time; cancel_scan ends the job as cancelled", async () => {
  const started = await main.call("start_site_scan", {
    url: base + "long.html",
    pages: ["/long.html", "/layout.html", "/good.html"],
  });
  const jobId = started.structuredContent.jobId;
  const second = await main.call("scan_page", { url: base + "good.html" });
  expect(second.isError).toBe(true);
  expect(second.content[0].text).toContain(jobId);
  expect(second.content[0].text).toContain("cancel_scan");
  expect(
    (await main.call("cancel_scan", { jobId })).structuredContent.state,
  ).toBe("cancelled");
  expect(
    (await main.call("get_scan_status", { jobId })).structuredContent.state,
  ).toBe("cancelled");
  expect((await main.call("get_scan_status", { jobId: "nope" })).isError).toBe(
    true,
  );
}, 60000);

test("scan_page hands over a jobId when the scan outlasts the wait", async () => {
  const quick = await connect({ waitMs: 1 });
  const r = await quick.call("scan_page", { url: base + "good.html" });
  const jobId = r.structuredContent.jobId;
  expect(r.structuredContent.state).toBe("running");
  expect(typeof jobId).toBe("string");
  let status = r.structuredContent;
  for (let i = 0; i < 120 && status.state === "running"; i++) {
    await Bun.sleep(1000);
    status = (await quick.call("get_scan_status", { jobId })).structuredContent;
  }
  expect(status.state).toBe("done");
  expect(typeof status.report.reportId).toBe("string");
}, 180000);

test("progress notifications arrive when the client asks for them", async () => {
  const seen: unknown[] = [];
  const r = await main.call("scan_page", { url: base + "good.html" }, (p) =>
    seen.push(p),
  );
  expect(r.structuredContent.state).toBe("done");
  expect(seen.length).toBeGreaterThan(0);
}, 180000);

test("invalid or unknown report ids are refused with a hint", async () => {
  const bad = await main.call("list_findings", { reportId: "..\\.." });
  expect(bad.isError).toBe(true);
  const unknown = await main.call("get_finding", {
    reportId: first,
    findingId: "0".repeat(64),
  });
  expect(unknown.isError).toBe(true);
  expect(unknown.content[0].text).toContain("list_reports");
  expect(
    (await main.call("get_tab_order", { reportId: first, page: 99 })).isError,
  ).toBe(true);
});

test("agent.md resources and the fix_accessibility prompt", async () => {
  const { resources } = await main.client.listResources();
  const brief = resources.find(
    (r) => r.uri === `fokus://reports/${first}/agent.md`,
  );
  expect(brief).toBeDefined();
  const read = await main.client.readResource({ uri: brief!.uri });
  expect((read.contents[0] as { text: string }).text).toContain(
    "# Poprawki dostępności",
  );
  const prompt = await main.client.getPrompt({
    name: "fix_accessibility",
    arguments: { url: base },
  });
  const text = (prompt.messages[0].content as { text: string }).text;
  expect(text).toContain("compareWith");
  expect(text).toContain("nakładek");
});
