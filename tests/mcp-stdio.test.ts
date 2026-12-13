import { test, expect, afterAll, beforeAll } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";

const site = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    const path = new URL(req.url).pathname;
    if (!/^\/[a-z]+\.html$/.test(path))
      return new Response("", { status: 404 });
    return new Response(Bun.file("fixtures" + path));
  },
});
const dir = resolve(".fokus/mcp-stdio");
const config = resolve(dir, "config.json");
beforeAll(async () => {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await writeFile(config, JSON.stringify({ domains: [site.url.host] }));
});
afterAll(() => site.stop(true));

/** The server under test: the compiled program when FOKUS_MCP_BIN is set, the sources otherwise. */
function start() {
  const args = ["mcp", "--config", config, "--out", resolve(dir, "raporty")];
  const bin = process.env.FOKUS_MCP_BIN;
  return Bun.spawn(
    bin ? [bin, ...args] : [process.execPath, "packages/cli/index.ts", ...args],
    { stdin: "pipe", stdout: "pipe", stderr: "pipe" },
  );
}
const send = (proc: ReturnType<typeof start>, message: object) =>
  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
const init = (proc: ReturnType<typeof start>) => {
  send(proc, {
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    },
  });
  send(proc, { method: "notifications/initialized" });
};

/** Reads stdout until a response with the given id arrives. */
async function until(proc: ReturnType<typeof start>, id: number, ms: number) {
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const deadline = Date.now() + ms;
  try {
    while (Date.now() < deadline) {
      const chunk = await Promise.race([
        reader.read(),
        Bun.sleep(deadline - Date.now()).then(() => ({
          done: true,
          value: undefined,
        })),
      ]);
      if (chunk.value) text += decoder.decode(chunk.value, { stream: true });
      if (
        text
          .split("\n")
          .some(
            (line) =>
              line.includes(`"id":${id},`) || line.includes(`"id":${id}}`),
          )
      )
        break;
      if (chunk.done) break;
    }
  } finally {
    reader.releaseLock();
  }
  return text;
}

test("stdout carries only JSON-RPC, including during a scan", async () => {
  const proc = start();
  try {
    init(proc);
    send(proc, { id: 2, method: "tools/list" });
    send(proc, {
      id: 3,
      method: "tools/call",
      params: {
        name: "scan_page",
        arguments: { url: site.url.href + "good.html" },
      },
    });
    const stdout = await until(proc, 3, 90000);
    const lines = stdout.split("\n").filter(Boolean);
    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const line of lines) expect(JSON.parse(line).jsonrpc).toBe("2.0");
    const result = JSON.parse(
      lines.find((l) => JSON.parse(l).id === 3)!,
    ).result;
    expect(result.structuredContent.state).toBe("done");
  } finally {
    proc.stdin.end();
    await proc.exited;
  }
  expect(await new Response(proc.stderr).text()).toContain("allowed hosts");
}, 120000);

test("closing the connection mid-scan ends the process", async () => {
  const proc = start();
  init(proc);
  send(proc, {
    id: 2,
    method: "tools/call",
    params: {
      name: "scan_page",
      arguments: { url: site.url.href + "long.html" },
    },
  });
  await Bun.sleep(1500);
  proc.stdin.end();
  expect(
    await Promise.race([proc.exited, Bun.sleep(10000).then(() => "hung")]),
  ).toBe(0);
}, 60000);
