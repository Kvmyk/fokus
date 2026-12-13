import { readFile } from "node:fs/promises";
import { XMLParser } from "fast-xml-parser";
import { allowed, type Config, type Report } from "../core";
import { Driver, throttle, mark } from "../engine";
import { walk, modals, formErrors } from "../interact";
import { rules, attribute } from "../rules";
import { Provider, judge } from "../judge";
import { blocked, replay, journey, woo } from "../journeys";
import { summarize, publish } from "../report";

export async function pages(
  base: string,
  c: Config,
  file: string | string[] | undefined,
  pause: () => Promise<void>,
) {
  const urls = new Set<string>();
  if (!file) return [allowed(base, c)];
  const add = (line: string) => {
    if (urls.size < c.maxPages && line.trim())
      urls.add(allowed(new URL(line.trim(), base).href, c));
  };
  if (Array.isArray(file)) file.forEach(add);
  else if (file !== "sitemap") {
    for (const line of (await readFile(file, "utf8")).split(/\r?\n/)) add(line);
  } else {
    const queue = [new URL("/sitemap.xml", base).href],
      visited = new Set<string>();
    while (
      queue.length &&
      urls.size < c.maxPages &&
      visited.size < c.maxPages + 5
    ) {
      const next = allowed(queue.shift()!, c);
      if (visited.has(next)) continue;
      visited.add(next);
      await pause();
      const res = await fetch(next, {
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
      });
      if (
        res.status >= 300 &&
        res.status < 400 &&
        res.headers.has("location")
      ) {
        queue.unshift(new URL(res.headers.get("location")!, next).href);
        continue;
      }
      if (!res.ok) throw Error("Sitemap HTTP " + res.status);
      const xml = await res.text();
      if (xml.length > 10000000 || /<!DOCTYPE/i.test(xml))
        throw Error("Sitemap XML");
      const doc = new XMLParser({
        removeNSPrefix: true,
        processEntities: false,
      }).parse(xml);
      for (const x of [doc.urlset?.url].flat())
        if (x?.loc) add(x.loc.replaceAll("&amp;", "&"));
      for (const x of [doc.sitemapindex?.sitemap].flat())
        if (x?.loc)
          queue.push(
            allowed(new URL(x.loc.replaceAll("&amp;", "&"), next).href, c),
          );
    }
  }
  if (!urls.size) throw Error("Pusta lista / Empty page list");
  return [...urls];
}
type Options = {
  out: string;
  /** "sitemap", a file with one address per line, or a list of addresses. */
  pages?: string | string[];
  journey?: string;
  judge?: boolean;
  signal?: AbortSignal;
  /** "visited" follows each page, viewport or journey step that was examined. */
  onProgress?: (
    stage: "rules" | "keyboard" | "dialogs" | "report" | "visited",
    tabs?: number,
  ) => void;
};
export async function scan(url: string, c: Config, opts: Options) {
  const pause = throttle(c.requestsPerSecond);
  allowed(url, c);
  const list = await pages(url, c, opts.pages, pause);
  const steps = opts.journey
    ? opts.journey === "woocommerce"
      ? woo
      : journey.parse(JSON.parse(await readFile(opts.journey, "utf8")))
    : undefined;
  const enabled = opts.judge || c.judge?.enabled;
  if (enabled && !c.judge) throw Error("Skonfiguruj judge / Configure judge");
  const provider = enabled ? new Provider(c.judge!) : undefined;
  opts.signal?.throwIfAborted();
  const driver = await Driver.launch(c, url, pause);
  const cancel = () => {
    void driver.close().catch(() => {});
  };
  opts.signal?.addEventListener("abort", cancel, { once: true });
  const initial = (): Report => ({
    schemaVersion: "1.0",
    pages: [],
    findings: [],
    fixes: [],
    warnings: [],
    summary: { confirmed: 0, likely: 0, "needs-review": 0, untested: [] },
  });
  const jobs = list.flatMap((base) =>
    c.viewports.map((viewport) => ({ base, viewport, r: initial() })),
  );
  let index = 0;
  async function worker() {
    while (index < jobs.length) {
      const { base, viewport, r } = jobs[index++];
      const h = await driver.newPage({
        viewport,
        locale: c.language === "pl" ? "pl-PL" : "en-US",
      });
      async function visit(journeyStep?: string, validate = false) {
        const current = allowed(h.page.url(), c);
        const focused = journeyStep ? await h.focusedElement() : null;
        const errors = validate ? await formErrors(h) : [];
        opts.onProgress?.("rules");
        const first = await rules(h);
        opts.onProgress?.("keyboard");
        const interaction = await walk(h, opts.out, journeyStep, (count) =>
          opts.onProgress?.("keyboard", count),
        );
        if (interaction.truncated)
          r.warnings.push("Limit Tab / Tab limit · " + current);
        const all = [...first, ...interaction.findings, ...errors];
        r.fixes.push(...(await attribute(h, all)));
        if (provider) {
          const ai = await judge(h, provider, all, opts.out);
          r.fixes.push(...ai.fixes);
          await attribute(h, ai.findings);
          all.push(...ai.findings);
          if (ai.stopped)
            r.warnings.push(
              ai.stopped +
                " · " +
                ai.skipped +
                " elementów bez oceny AI / elements without AI assessment · " +
                current,
            );
        }
        opts.onProgress?.("dialogs");
        const dialogs = await modals(h, (name) => blocked(name, c));
        await attribute(h, dialogs);
        // A dialog trigger can be a link. Later journey steps expect the page they were recorded on.
        if (journeyStep && h.page.url() !== current) await h.goto(current);
        // Screenshots with the element marked. They are evidence only and never change a result.
        await mark(h, [...all, ...dialogs], opts.out, journeyStep).catch((e) =>
          console.error("Zrzuty / Screenshots · " + current + " · " + e),
        );
        for (const f of [...all, ...dialogs])
          r.findings.push({ ...f, journeyStep });
        r.pages.push({
          url: current,
          viewport,
          journeyStep,
          focusSequence: interaction.sequence,
        });
        opts.onProgress?.("visited");
        if (journeyStep)
          await h.page.evaluate((sel) => {
            const previous = sel
              ? (window.fokusFind(sel) as HTMLElement | null)
              : null;
            if (previous) previous.focus();
            else (window.fokusActive() as HTMLElement | null)?.blur?.();
          }, focused?.selector);
      }
      try {
        if (steps) await replay(h, base, steps, visit);
        else {
          await h.goto(base);
          await visit();
        }
      } catch (e) {
        r.warnings.push(base + " · " + String(e).slice(0, 600));
      } finally {
        await h.close();
      }
    }
  }
  try {
    opts.signal?.throwIfAborted();
    await Promise.all(
      Array.from(
        {
          length: Math.min(
            jobs.length,
            provider || process.env.FOKUS_TOKEN ? 1 : c.concurrency,
          ),
        },
        worker,
      ),
    );
  } finally {
    opts.signal?.removeEventListener("abort", cancel);
    await driver.close();
  }
  opts.signal?.throwIfAborted();
  opts.onProgress?.("report");
  const r = initial();
  for (const job of jobs) {
    r.pages.push(...job.r.pages);
    r.findings.push(...job.r.findings);
    r.fixes.push(...job.r.fixes);
    r.warnings.push(...job.r.warnings);
  }
  const report = summarize(r);
  await publish(report, opts.out, c.language);
  return report;
}
