import { test, expect } from "bun:test";
import { allowed } from "../packages/core";
import { BusyError, Jobs, type Runner } from "../packages/mcp/jobs";
import { Domains, DomainError, mcpConfigSchema } from "../packages/mcp/domains";

const slow: Runner = (signal, progress) =>
  new Promise((ok, no) => {
    const timer = setTimeout(() => {
      progress("rules");
      progress("keyboard", 7);
      progress("visited");
      ok(null);
    }, 200);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      no(Error("aborted"));
    });
  });
const spec = (reportId: string, timeoutMs = 5000) => ({
  kind: "page" as const,
  reportId,
  dir: "d",
  timeoutMs,
  run: slow,
});

test("one job at a time, waiting, cancel and time limit", async () => {
  const jobs = new Jobs();
  const updates: string[] = [];
  const a = jobs.start({
    ...spec("r1"),
    onUpdate: (j) => updates.push(j.stage),
  });
  expect(a.stage).toBe("loading");
  let busy: unknown;
  try {
    jobs.start(spec("r2"));
  } catch (e) {
    busy = e;
  }
  expect(busy).toBeInstanceOf(BusyError);
  expect((busy as BusyError).jobId).toBe(a.id);
  expect((await jobs.wait(a, 10)).state).toBe("running");
  expect(await jobs.wait(a, 5000)).toMatchObject({
    state: "done",
    pagesDone: 1,
    tabs: 7,
    stage: "keyboard",
  });
  expect(updates).toContain("rules");
  expect(jobs.active()).toBeUndefined();
  expect(jobs.get(a.id)).toBe(a);

  const b = jobs.start(spec("r3"));
  expect((await jobs.cancel(b.id))!.state).toBe("cancelled");
  const c = jobs.start(spec("r4", 20));
  expect(await jobs.wait(c, 5000)).toMatchObject({
    state: "failed",
    error: expect.stringContaining("Time limit"),
  });
  const d = jobs.start({
    ...spec("r5"),
    run: async () => {
      throw Error("boom");
    },
  });
  expect(await jobs.wait(d, 5000)).toMatchObject({
    state: "failed",
    error: expect.stringContaining("boom"),
  });
  // A caller that gives up cancels the job it was waiting for.
  const e = jobs.start(spec("r6"));
  const caller = new AbortController();
  const waiting = jobs.wait(e, 5000, caller.signal);
  caller.abort();
  expect((await waiting).state).toBe("cancelled");
  expect(await jobs.cancel("unknown")).toBeUndefined();
});

const never = { canAsk: false, ask: async () => true };
const yes = { canAsk: true, ask: async () => true };

test("hosts: listed pass, unknown ask, refusal and no elicitation explain the next step", async () => {
  const d = new Domains(
    mcpConfigSchema.parse({ domains: ["listed.pl"] }),
    "pl",
    "/cfg/config.json",
  );
  await d.ensure("https://listed.pl/a", never, "/r");
  await expect(d.ensure("https://sklep.pl/", never, "/r")).rejects.toThrow(
    "/cfg/config.json",
  );
  await expect(
    d.ensure(
      "https://sklep.pl/",
      { canAsk: true, ask: async () => false },
      "/r",
    ),
  ).rejects.toThrow(DomainError);
  let question = "";
  await d.ensure(
    "https://sklep.pl/",
    {
      canAsk: true,
      ask: async (m) => {
        question = m;
        return true;
      },
    },
    "/raporty",
  );
  expect(question).toContain("sklep.pl");
  expect(question).toContain("/raporty");
  expect(d.configFor().domains).toEqual(
    expect.arrayContaining(["listed.pl", "sklep.pl", "www.sklep.pl"]),
  );
  expect(d.configFor().judge).toBeUndefined();
  expect(d.configFor([{ width: 390, height: 844 }]).viewports).toEqual([
    { width: 390, height: 844 },
  ]);
  const empty = new Domains(mcpConfigSchema.parse({}), "en");
  await expect(empty.ensure("https://sklep.pl/", never, "/r")).rejects.toThrow(
    "--config",
  );
});

test("journey confirmation is separate from host approval", async () => {
  const d = new Domains(
    mcpConfigSchema.parse({ domains: ["listed.pl"] }),
    "pl",
  );
  await d.ensure("https://sklep.pl/", yes, "/r");
  await expect(d.confirmJourney("https://sklep.pl/", never)).rejects.toThrow(
    DomainError,
  );
  await d.confirmJourney("https://listed.pl/", never);
  let asked = "";
  await expect(
    d.confirmJourney("https://listed.pl/", {
      canAsk: true,
      ask: async (m) => {
        asked = m;
        return false;
      },
    }),
  ).rejects.toThrow(DomainError);
  expect(asked).toContain("koszyka");
  await d.confirmJourney("https://sklep.pl/", yes);
});

test("unsafe or unusual addresses are refused or normalised", async () => {
  const d = new Domains(
    mcpConfigSchema.parse({ domains: ["Listed.PL"] }),
    "pl",
  );
  for (const bad of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://u:p@sklep.pl/",
    "not a url",
  ])
    expect(() => d.hostOf(bad)).toThrow(DomainError);
  expect(d.hostOf("HTTP://Sklep.PL/x")).toBe("sklep.pl");
  await d.ensure("https://LISTED.pl/", never, "/r");
  await d.ensure("https://żółw.pl/", yes, "/r");
  expect(() => allowed("https://ŻÓŁW.pl/koszyk", d.configFor())).not.toThrow();
});
