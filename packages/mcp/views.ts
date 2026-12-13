import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { redact, type Certainty, type Finding, type Report } from "../core";
import { diff } from "../report";
import { groups, guidance, type Language } from "../report/guidance";
import { count, evidencePath } from "../report/html";
import { ReportError, summaryOf, type Summary } from "./reports";

/** Result sizes that keep one tool call well under the hosts' output limits. */
export const limits = {
  groups: 15,
  idsPerGroup: 5,
  findingsDefault: 20,
  findingsMax: 50,
  html: 2000,
  tabSteps: 20,
  tabOrder: 100,
  diff: 30,
};
const levels: Certainty[] = ["confirmed", "likely", "needs-review"];
type Forms = [pl: [string, string, string], en: [string, string]];
const nouns = {
  groups: [
    ["grupy", "grup", "grup"],
    ["group", "groups"],
  ],
  findings: [
    ["wyniku", "wyników", "wyników"],
    ["finding", "findings"],
  ],
  steps: [
    ["kroku", "kroków", "kroków"],
    ["step", "steps"],
  ],
  chars: [
    ["znaku", "znaków", "znaków"],
    ["character", "characters"],
  ],
} satisfies Record<string, Forms>;

/** "Pokazano 15 z 22 grup." / "Showing 15 of 22 groups." */
function shown(
  lang: Language,
  n: number,
  total: number,
  noun: keyof typeof nouns,
) {
  const [pl, en] = nouns[noun] as Forms;
  return lang === "pl"
    ? `Pokazano ${n} z ${count(total, lang, pl, en)}.`
    : `Showing ${n} of ${count(total, lang, pl, en)}.`;
}

export type GroupView = {
  ruleId: string;
  title: string;
  certainty: Certainty;
  wcag: string[];
  count: number;
  findingIds: string[];
};
export type DiffItem = {
  id: string;
  ruleId: string;
  title: string;
  url: string;
  selector: string;
};
export type DiffView = {
  resolved: DiffItem[];
  new: DiffItem[];
  unchanged: number;
  note: string;
  truncated: string[];
};
export type ReportView = {
  reportId: string;
  url: string;
  summary: Summary;
  warnings: string[];
  groups: GroupView[];
  untestedCriteria: number;
  files: { html: string; agent: string };
  diff?: DiffView;
  truncated: string[];
};

/** Findings grouped by rule, most certain first, then by impact and number of places, as in the report. */
const ordered = (findings: Finding[]) =>
  levels.flatMap((level) => groups(findings, level));

export function reportView(
  report: Report,
  reportId: string,
  dir: string,
  lang: Language,
  previous?: Report,
): ReportView {
  const all = ordered(report.findings);
  const truncated: string[] = [];
  if (all.length > limits.groups)
    truncated.push(shown(lang, limits.groups, all.length, "groups"));
  return {
    reportId,
    url: report.pages[0]?.url ?? report.findings[0]?.url ?? "",
    summary: summaryOf(report),
    warnings: report.warnings,
    groups: all.slice(0, limits.groups).map((group) => ({
      ruleId: group[0].ruleId,
      title: guidance(group[0], lang)[0],
      certainty: group[0].certainty,
      wcag: group[0].wcag,
      count: group.length,
      findingIds: group.slice(0, limits.idsPerGroup).map((f) => f.id),
    })),
    untestedCriteria: report.summary.untested.length,
    files: {
      html: resolve(dir, "report.html"),
      agent: resolve(dir, "agent.md"),
    },
    ...(previous ? { diff: diffView(previous, report, lang) } : {}),
    truncated,
  };
}

export type FindingItem = {
  id: string;
  ruleId: string;
  certainty: Certainty;
  severity: Finding["severity"];
  title: string;
  message: string;
  url: string;
  journeyStep?: string;
  selector: string;
  hasScreenshots: boolean;
};

export function findingsPage(
  report: Report,
  lang: Language,
  q: {
    certainty?: Certainty;
    ruleId?: string;
    url?: string;
    limit?: number;
    offset?: number;
  },
) {
  const matching = ordered(report.findings)
    .flat()
    .filter(
      (f) =>
        (!q.certainty || f.certainty === q.certainty) &&
        (!q.ruleId || f.ruleId === q.ruleId) &&
        (!q.url || f.url === q.url),
    );
  const limit = Math.min(
    Math.max(1, Math.trunc(q.limit ?? limits.findingsDefault)),
    limits.findingsMax,
  );
  const offset = Math.max(0, Math.trunc(q.offset ?? 0));
  const items: FindingItem[] = matching
    .slice(offset, offset + limit)
    .map((f) => ({
      id: f.id,
      ruleId: f.ruleId,
      certainty: f.certainty,
      severity: f.severity,
      title: guidance(f, lang)[0],
      message: f.message[lang],
      url: f.url,
      ...(f.journeyStep ? { journeyStep: f.journeyStep } : {}),
      selector: f.selector,
      hasScreenshots: !!(
        f.evidence.overview ||
        f.evidence.zoom ||
        f.evidence.screenshot
      ),
    }));
  const truncated =
    items.length < matching.length
      ? [shown(lang, items.length, matching.length, "findings")]
      : [];
  return { total: matching.length, offset, items, truncated };
}

export type FindingDetail = {
  id: string;
  title: string;
  advice: string;
  message: string;
  ruleId: string;
  wcag: string[];
  en301549: string[];
  certainty: Certainty;
  severity: Finding["severity"];
  url: string;
  journeyStep?: string;
  selector: string;
  html?: string;
  note?: string;
  tabOrder?: { name: string; role: string; selector: string }[];
  fix?: { kind: string; before: string; after: string };
  files: string[];
  truncated: string[];
};
export type Image = { data: string; mimeType: "image/jpeg" | "image/png" };

const missingFinding = (id: string) =>
  new ReportError(
    "Nie ma takiego wyniku / No such finding: " +
      id.slice(0, 80) +
      ". Identyfikatory podają scan_page i list_findings, a raporty list_reports / scan_page and list_findings give finding ids, list_reports gives reports.",
  );

export async function findingDetail(
  report: Report,
  dir: string,
  findingId: string,
  lang: Language,
  images: "zoom" | "both" | "none",
): Promise<{ detail: FindingDetail; images: Image[] }> {
  const f = report.findings.find((x) => x.id === findingId);
  if (!f) throw missingFinding(findingId);
  const e = f.evidence;
  const [title, advice] = guidance(f, lang);
  const truncated: string[] = [];
  let html = e.html === undefined ? undefined : redact(e.html);
  if (html && html.length > limits.html) {
    truncated.push(
      lang === "pl"
        ? `HTML skrócono do ${count(limits.html, lang, ...(nouns.chars as Forms))}.`
        : `HTML cut to ${count(limits.html, lang, ...(nouns.chars as Forms))}.`,
    );
    html = html.slice(0, limits.html) + "…";
  }
  const sequence = e.focusSequence ?? [];
  if (sequence.length > limits.tabSteps)
    truncated.push(shown(lang, limits.tabSteps, sequence.length, "steps"));
  const fix = report.fixes.find((x) => x.findingId === f.id);
  const focus =
    f.ruleId === "kbd:focus-visible" && e.screenshot
      ? [e.screenshot + ".before.png", e.screenshot]
      : [];
  const wanted =
    images === "none"
      ? []
      : [
          ...(images === "both"
            ? [e.overview, e.zoom]
            : [e.zoom ?? e.overview]),
          ...focus,
        ];
  const safe = (names: (string | undefined)[]) =>
    names.filter((n): n is string => !!n && evidencePath.test(n));
  const pictures: Image[] = [];
  for (const name of safe(wanted)) {
    const data = await readFile(resolve(dir, name), "base64").catch(() => "");
    if (data)
      pictures.push({
        data,
        mimeType: name.endsWith(".jpg") ? "image/jpeg" : "image/png",
      });
  }
  const files: string[] = [];
  for (const name of safe([e.overview, e.zoom, ...focus]))
    if (await Bun.file(resolve(dir, name)).exists())
      files.push(resolve(dir, name));
  return {
    detail: {
      id: f.id,
      title,
      advice,
      message: f.message[lang],
      ruleId: f.ruleId,
      wcag: f.wcag,
      en301549: f.en301549,
      certainty: f.certainty,
      severity: f.severity,
      url: f.url,
      ...(f.journeyStep ? { journeyStep: f.journeyStep } : {}),
      selector: f.selector,
      ...(html === undefined ? {} : { html }),
      ...(e.note ? { note: redact(e.note) } : {}),
      ...(sequence.length
        ? {
            tabOrder: sequence
              .slice(0, limits.tabSteps)
              .map(({ name, role, selector }) => ({ name, role, selector })),
          }
        : {}),
      ...(fix
        ? { fix: { kind: fix.kind, before: fix.before, after: fix.after } }
        : {}),
      files,
      truncated,
    },
    images: pictures,
  };
}

export function tabOrder(report: Report, page: number, lang: Language = "pl") {
  const p = report.pages[page];
  if (!p)
    throw new ReportError(
      `Nie ma strony o numerze ${page}; raport ma ich ${report.pages.length} / No page with index ${page}; the report has ${report.pages.length}.`,
    );
  const total = p.focusSequence.length;
  return {
    url: p.url,
    ...(p.journeyStep ? { journeyStep: p.journeyStep } : {}),
    viewport: { width: p.viewport.width, height: p.viewport.height },
    steps: p.focusSequence.slice(0, limits.tabOrder).map((e) => ({
      name: e.name,
      role: e.role,
      selector: e.selector,
      y: e.rect.y,
    })),
    total,
    truncated:
      total > limits.tabOrder
        ? [shown(lang, limits.tabOrder, total, "steps")]
        : [],
  };
}

export function diffView(
  previous: Report,
  current: Report,
  lang: Language,
): DiffView {
  const before = new Set(previous.pages.map((p) => p.url));
  const after = new Set(current.pages.map((p) => p.url));
  const common = new Set([...after].filter((u) => before.has(u)));
  const all = new Set([...before, ...after]);
  const only = (r: Report) => ({
    ...r,
    findings: r.findings.filter((f) => common.has(f.url)),
  });
  const d = diff(only(previous), only(current));
  const item = (f: Finding): DiffItem => ({
    id: f.id,
    ruleId: f.ruleId,
    title: guidance(f, lang)[0],
    url: f.url,
    selector: f.selector,
  });
  const truncated: string[] = [];
  if (common.size < all.size)
    truncated.push(
      lang === "pl"
        ? `Porównano tylko strony zbadane w obu skanach (${common.size} z ${all.size}).`
        : `Only pages scanned in both runs were compared (${common.size} of ${all.size}).`,
    );
  for (const list of [d.resolved, d.new])
    if (list.length > limits.diff)
      truncated.push(shown(lang, limits.diff, list.length, "findings"));
  return {
    resolved: d.resolved.slice(0, limits.diff).map(item),
    new: d.new.slice(0, limits.diff).map(item),
    unchanged: only(current).findings.length - d.new.length,
    note:
      lang === "pl"
        ? "Zmiana selektora elementu wygląda jak para: rozwiązany i nowy wynik."
        : "A changed element selector shows up as one resolved and one new finding.",
    truncated,
  };
}
