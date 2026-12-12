import { renderReport } from "./html";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Report, type Finding, reportSchema, wcagAA } from "../core";
import { axeCoverage } from "../rules";

export function summarize(r: Report) {
  const seen = new Map<string, Finding>();
  const ranks = { confirmed: 3, likely: 2, "needs-review": 1 };
  for (const f of r.findings)
    if (
      !seen.has(f.id) ||
      ranks[seen.get(f.id)!.certainty] < ranks[f.certainty]
    )
      seen.set(f.id, f);
  r.findings = [...seen.values()];
  r.fixes = [...new Map(r.fixes.map((f) => [f.findingId, f])).values()];
  const tested = new Set([
    ...axeCoverage,
    "1.4.10",
    "1.4.12",
    "1.4.4",
    "2.1.1",
    "2.1.2",
    "2.4.3",
    "2.4.7",
    "2.4.11",
    "1.3.1",
    ...r.findings.flatMap((f) => f.wcag),
  ]);
  r.summary = {
    confirmed: 0,
    likely: 0,
    "needs-review": 0,
    untested: wcagAA.filter((id) => !tested.has(id)),
  };
  for (const f of r.findings) r.summary[f.certainty]++;
  return reportSchema.parse(r);
}
export function diff(old: Report, current: Report) {
  const missing = (a: Report, b: Report) => {
    const ids = new Set(b.findings.map((f) => f.id));
    return a.findings.filter((f) => !ids.has(f.id));
  };
  return {
    new: missing(current, old),
    resolved: missing(old, current),
    warnings: current.warnings,
  };
}
const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const words = {
  pl: {
    pages: "Zbadane strony i stany",
    focus: "Kroki Tab",
    jump: "Przejdź do wyników",
    draft: "Szkic deklaracji dostępności do uzupełnienia przez człowieka",
    details:
      "Organizacja, zakres, data, kontakt, procedura zgłoszeń i terminy poprawek wymagają uzupełnienia.",
    summary:
      "Wyniki automatyczne obejmują tylko część kryteriów. Potrzebna jest ocena człowieka.",
    confirmed: "Wykryte automatycznie",
    likely: "Prawdopodobne",
    "needs-review": "Do sprawdzenia",
    manual: "Kryteria WCAG 2.2 A i AA poza zakresem testów",
    issue: "Problem",
    where: "Strona i element",
    known: "Wykryte problemy i kwestie do weryfikacji",
    warn: "Ograniczenia skanu",
  },
  en: {
    pages: "Pages and states tested",
    focus: "Tab steps",
    jump: "Skip to results",
    draft: "Draft accessibility statement for human completion",
    details:
      "Complete the organisation, scope, date, contact, feedback procedure and remediation timeline.",
    summary:
      "Automated checks cover only part of the criteria. Human review is required.",
    confirmed: "Automatically detected",
    likely: "Likely",
    "needs-review": "Needs review",
    manual: "WCAG 2.2 A and AA criteria outside test coverage",
    issue: "Issue",
    where: "Page and element",
    known: "Detected issues and items for review",
    warn: "Scan limitations",
  },
};
type Lang = keyof typeof words;
function declaration(r: Report, lang: Lang) {
  const l = words[lang],
    title = l.draft;
  const rows = r.findings.map(
    (
      f,
    ) => `<tr><th scope="row">${esc(f.message[lang])}<br><code>${esc(f.ruleId)}</code><br>${l[f.certainty]} · ${f.severity}</th>
 <td>${esc(f.url)} <code>${esc(f.selector)}</code> ${esc(f.journeyStep ?? "")}<br>${esc(f.sourceRef ?? f.source)}</td>
 <td>${esc(f.wcag.join(", "))}<br>${esc(f.en301549.join(", "))}</td>
</tr>`,
  );
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
 <style>body{font:1.05rem/1.6 system-ui;color:#172444;max-width:80rem;margin:auto;padding:3vw}h1{border-bottom:4px solid #006753}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{text-align:left;vertical-align:top;padding:.65rem;border:1px solid #587187;overflow-wrap:anywhere}thead{background:#172444;color:white}img{max-width:100%}tr:nth-child(even){background:#eff7f5}code{font-size:.94em}div{overflow:auto}div:focus{outline:3px solid #006753}@media(max-width:50rem){table{min-width:45rem}}</style>
 <main><h1>${title}</h1><p>${l.details} ${l.summary}</p>
 <a href="#issues">${l.jump}</a>
 <details><summary>${l.pages} (${r.pages.length})</summary>
 <ol>${r.pages.map((p) => "<li>" + esc(p.url) + " · " + p.viewport.width + " × " + p.viewport.height + " · " + l.focus + " " + p.focusSequence.length + " " + esc(p.journeyStep ?? "") + "</li>").join("")}</ol>
 </details>
 <p>${(["confirmed", "likely", "needs-review"] as const).map((k) => l[k] + " " + r.summary[k]).join(" · ")}</p>
 ${r.warnings.length ? "<h2>" + l.warn + "</h2><ul>" + r.warnings.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>" : ""}
 <h2>${l.manual}</h2><p>${r.summary.untested.join(", ")}</p>
 <h2 id="issues">${l.known}</h2><div tabindex="0" role="region" aria-labelledby="issues"><table><thead><tr><th scope="col">${l.issue}</th><th scope="col">${l.where}</th><th scope="col">WCAG / EN 301 549</th></tr></thead><tbody>${rows.join("")}</tbody></table></div></main></html>`;
}
export function sarif(r: Report, lang: Lang) {
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "Fokus",
            rules: [...new Set(r.findings.map((f) => f.ruleId))].map((id) => ({
              id,
            })),
          },
        },
        results: r.findings.map((f) => ({
          ruleId: f.ruleId,
          level:
            f.certainty === "confirmed"
              ? "error"
              : f.certainty === "likely"
                ? "warning"
                : "note",
          message: {
            text: f.message[lang] + " · " + f.selector + " · " + f.url,
          },
          partialFingerprints: { fokusId: f.id },
          locations: [
            { physicalLocation: { artifactLocation: { uri: f.url } } },
          ],
          properties: { wcag: f.wcag, en301549: f.en301549 },
        })),
      },
    ],
  };
}
export async function publish(r: Report, out: string, lang: Lang) {
  await mkdir(out, { recursive: true });
  const save = (file: string, data: string) => writeFile(join(out, file), data);
  await save("report.json", JSON.stringify(r, null, 2));
  await save("report.sarif", JSON.stringify(sarif(r, lang), null, 2));
  await save("report.html", await renderReport(r, out, lang));
  for (const language of ["pl", "en"] as const)
    await save("declaration-" + language + ".html", declaration(r, language));
}
