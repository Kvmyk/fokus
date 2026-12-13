import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Report, type Finding, type Fix, type Certainty } from "../core";
import { groups, guidance, type Language } from "./guidance";
import { styles } from "./styles";

const levels: Certainty[] = ["confirmed", "likely", "needs-review"];
export const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Fill level encodes certainty: full, half, empty. Text always names the level too. */
const ring =
  '<circle cx="7" cy="7" r="5.25" fill="none" stroke="currentColor" stroke-width="1.5"/>';
export const glyphs: Record<Certainty, string> = {
  confirmed: '<circle cx="7" cy="7" r="6" fill="currentColor"/>',
  likely:
    ring + '<path d="M7 1.75a5.25 5.25 0 0 1 0 10.5z" fill="currentColor"/>',
  "needs-review": ring,
};
export const glyph = (level: Certainty) =>
  '<svg class="glyph" aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">' +
  glyphs[level] +
  "</svg>";
export const logo =
  '<span class="brand"><svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36"><rect width="36" height="36" rx="7" fill="#14243b"/><rect x="4.5" y="4.5" width="27" height="27" rx="4" fill="none" stroke="#ffd43b" stroke-width="2"/><path d="M10 18h13m-4.5-4.5L23 18l-4.5 4.5M26.5 12.5v11" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Fokus</span>';

/** "5 stron", "1 page": Polish has three plural forms. */
export function count(
  n: number,
  lang: Language,
  pl: [one: string, few: string, many: string],
  en: [one: string, other: string],
) {
  if (lang === "en") return n + " " + (n === 1 ? en[0] : en[1]);
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
  return n + " " + (n === 1 ? pl[0] : few ? pl[1] : pl[2]);
}

function labels(lang: Language) {
  const pl = lang === "pl";
  return {
    title: pl ? "Raport dostępności" : "Accessibility report",
    confirmed: pl ? "Wykryte problemy" : "Detected issues",
    likely: pl ? "Prawdopodobne problemy" : "Likely issues",
    "needs-review": pl ? "Do sprawdzenia" : "Needs review",
    about: {
      confirmed: pl
        ? "Test wykazał konkretny problem. Zacznij od tych miejsc."
        : "The tests detected a specific problem. Start with these items.",
      likely: pl
        ? "Skaner zauważył sygnał problemu. Powtórz opisany test, zanim zlecisz zmianę."
        : "The scanner found a possible issue. Repeat the test before making a change.",
      "needs-review": pl
        ? "W tych miejscach sam pomiar nie wystarcza do oceny."
        : "The automated tests could not determine the outcome here.",
    },
    scope: pl ? "Jak przebiegał skan?" : "How did the scan work?",
    severity: pl
      ? {
          critical: "krytyczny",
          serious: "poważny",
          moderate: "umiarkowany",
          minor: "niewielki",
        }
      : {
          critical: "critical",
          serious: "serious",
          moderate: "moderate",
          minor: "minor",
        },
    sources: pl
      ? {
          content: "treść",
          script: "skrypt",
          template: "szablon",
          plugin: "wtyczka",
          unknown: "nieustalone",
        }
      : {
          content: "content",
          script: "script",
          template: "template",
          plugin: "plugin",
          unknown: "unknown",
        },
    page: pl ? "Strona" : "Page",
    step: pl ? "krok" : "step",
    tabs: pl ? "Kroki Tab" : "Tab steps",
    tech: pl ? "Szczegóły techniczne" : "Technical details",
    more: pl ? "Pokaż pozostałe miejsca" : "Show other locations",
    element: pl ? "Element" : "Element",
    source: pl ? "Źródło" : "Source",
    impact: pl ? "Wpływ" : "Impact",
  };
}
const places = (n: number, lang: Language) =>
  count(n, lang, ["miejsce", "miejsca", "miejsc"], ["location", "locations"]);

function sample(f: Finding, lang: Language) {
  const note = f.evidence.note ?? "";
  const contrast = note.match(
    /contrast of ([\d.]+) .*?Expected contrast ratio of ([\d.]+):1/i,
  );
  if (!contrast || f.ruleId !== "axe:color-contrast") return "";
  const a = Number(contrast[1]).toLocaleString(lang),
    b = Number(contrast[2]).toLocaleString(lang);
  return lang === "pl"
    ? `<span class="ratio">Kontrast <strong>${a}:1</strong>, wymagane co najmniej ${b}:1</span>`
    : `<span class="ratio">Contrast <strong>${a}:1</strong>, at least ${b}:1 required</span>`;
}

/** Locations per group shown with screenshots. The rest keep their text, so the report stays small. */
export const pictured = 3;
// Only embed images written by the scanner. Report files must not read arbitrary paths.
export const evidencePath =
  /^(?:focus\/[a-f0-9]+-\d+\.png(?:\.before\.png)?|shots\/[a-f0-9]+-\d+(?:-zoom)?\.jpg)$/;
async function shot(out: string, name: string, label: string, kind = "") {
  if (!evidencePath.test(name)) return "";
  const data = await readFile(join(out, name), "base64").catch(() => "");
  const type = name.endsWith(".jpg") ? "jpeg" : "png";
  return data
    ? `<figure${kind ? ` class="${kind}"` : ""}><figcaption>${label}</figcaption><img loading="lazy" alt="" src="data:image/${type};base64,${data}"></figure>`
    : "";
}
function elementLabel(f: Finding, name: string | undefined, lang: Language) {
  const html = f.evidence.html ?? "";
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replaceAll("&amp;", "&")
    .replaceAll("&nbsp;", " ");
  const attr = html.match(/\b(?:aria-label|alt|placeholder)="([^"]+)"/i)?.[1];
  const label = name || (text.length < 140 && text) || attr;
  if (label)
    return (lang === "pl" ? "„" : "“") + esc(label.slice(0, 120)) + "”";
  const tag = html.match(/^<([a-z0-9]+)/i)?.[1];
  const names: Record<string, string[]> = {
    input: ["Pole formularza", "Form field"],
    button: ["Przycisk", "Button"],
    img: ["Obraz", "Image"],
    a: ["Link", "Link"],
    html: ["Cała strona", "Whole page"],
    select: ["Lista wyboru", "Select box"],
    iframe: ["Osadzona ramka", "Embedded frame"],
  };
  return (
    names[tag ?? ""]?.[lang === "pl" ? 0 : 1] ??
    (lang === "pl" ? "Element strony" : "Page element")
  );
}

async function location(
  f: Finding,
  lang: Language,
  out: string,
  focusName?: string,
  fix?: Fix,
  pictures = true,
) {
  const l = labels(lang),
    pl = lang === "pl",
    e = f.evidence;
  const url = new URL(f.url);
  const step = f.journeyStep?.match(/^\d+/)?.[0];
  const path =
    url.pathname === "/" ? (pl ? "Strona główna" : "Home page") : url.pathname;
  const title = elementLabel(f, focusName, lang);
  let images = "";
  if (pictures && e.overview)
    images += await shot(
      out,
      e.overview,
      pl ? "Miejsce na stronie" : "Place on the page",
      "overview",
    );
  if (e.screenshot) {
    if (f.ruleId === "kbd:focus-visible")
      images += await shot(
        out,
        e.screenshot + ".before.png",
        pl ? "Bez zaznaczenia" : "Without focus",
      );
    images += await shot(
      out,
      e.screenshot,
      pl ? "Po naciśnięciu Tab" : "After pressing Tab",
    );
  } else if (pictures && e.zoom)
    images += await shot(out, e.zoom, pl ? "Zbliżenie" : "Close-up", "zoom");
  const sequence = e.focusSequence
    ?.map((el) => esc(el.name || el.selector))
    .join(" → ");
  const fact = (term: string, value: string) =>
    value ? `<dt>${term}</dt><dd>${value}</dd>` : "";
  return `<li class="location">
 <div class="place"><strong>${title}</strong><small>${esc(path)}${step ? ", " + l.step + " " + step : ""}</small></div>
 ${sample(f, lang)}
 ${sequence ? `<p>${pl ? "Kolejność Tab" : "Tab order"}: ${sequence}</p>` : ""}
 ${images ? '<div class="samples">' + images + "</div>" : ""}
 ${
   fix
     ? `<div class="fix"><p><b>${pl ? "Propozycja do zatwierdzenia w WordPressie" : "Proposed change for approval in WordPress"}</b></p><dl class="facts">${fact(pl ? "Przed" : "Before", "<code>" + (esc(fix.before) || "∅") + "</code>")}${fact(pl ? "Po" : "After", "<code>" + (esc(fix.after) || "∅") + "</code>")}</dl></div>`
     : ""
 }
 <details class="technical"><summary>${l.tech}</summary><div>
 <p>${esc(f.message[lang])}</p>
 <dl class="facts">
 ${fact(l.page, esc(f.url) + (f.journeyStep ? ", " + esc(f.journeyStep) : ""))}
 ${fact(l.element, "<code>" + esc(f.selector) + "</code>")}
 ${fact(l.source, esc(f.sourceRef ?? l.sources[f.source]))}
 ${fact(l.impact, l.severity[f.severity] + ", <code>" + esc(f.ruleId) + "</code>")}
 ${fact("WCAG", esc(f.wcag.join(", ")) || "—")}
 ${fact("EN 301 549", esc(f.en301549.join(", ")) || "—")}
 </dl>
 ${e.html ? "<pre>" + esc(e.html) + "</pre>" : ""}
 ${e.note ? "<pre>" + esc(e.note) + "</pre>" : ""}
 </div></details></li>`;
}

function coverage(r: Report, lang: Language) {
  const pl = lang === "pl",
    l = labels(lang);
  const rows = r.pages
    .map(
      (p) =>
        `<tr><td>${esc(p.url)}${p.journeyStep ? "<br>" + esc(p.journeyStep) : ""}</td><td>${p.viewport.width} × ${p.viewport.height}</td><td>${p.focusSequence.length}</td></tr>`,
    )
    .join("");
  return `<section class="panel" id="scope" tabindex="-1">
 <h2>${l.scope}</h2>
 ${
   !r.pages.length
     ? ""
     : `<ol>
 <li>${pl ? "Fokus otworzył stronę w osobnym oknie przeglądarki w tle i sprawdził m.in. kontrast, opisy obrazów oraz etykiety pól." : "Fokus opened the page in an isolated browser context and tested contrast, image alternatives and form labels."}</li>
 <li>${pl ? "Zwęził widok do 320 pikseli. Osobno zwiększył odstępy w tekście i podwoił rozmiar liter, szukając uciętej treści." : "It checked a 320 pixel viewport, then tested increased text spacing and doubled font sizes separately for clipping."}</li>
 <li>${pl ? "Naciskał Tab i śledził, który element jest aktywny. Porównywał zrzuty, żeby sprawdzić, czy zaznaczenie widać. W rozpoznanych oknach dialogowych sprawdzał też Enter i Escape." : "It pressed Tab, tracked the active element and compared screenshots to check focus visibility. It also tested Enter and Escape on recognised dialogs."}</li>
 <li>${pl ? "Połączył powtórzenia tej samej reguły dla tego samego elementu i adresu. Liczby u góry dotyczą miejsc, a nie liczby różnych przyczyn." : "Repeated results for the same rule, element and URL were combined. Counts refer to occurrences, not distinct causes."}</li>
 </ol>
 <details><summary>${pl ? "Zbadane strony i stany" : "Pages and states tested"} (${r.pages.length})</summary>
 <table><caption>${pl ? "Rozmiar widoku i liczba zapisanych kroków klawiatury" : "Viewport size and recorded keyboard steps"}</caption>
 <thead><tr><th scope="col">${l.page}</th><th scope="col">${pl ? "Rozmiar" : "Size"}</th><th scope="col">${l.tabs}</th></tr></thead><tbody>${rows}</tbody></table>
 </details>`
 }
 <details><summary>${pl ? "Kryteria WCAG 2.2 A i AA poza zakresem testów" : "WCAG 2.2 A and AA criteria outside test coverage"} (${r.summary.untested.length})</summary>
 <p>${r.summary.untested.join(", ")}</p></details>
 </section>`;
}

export async function renderReport(r: Report, out: string, lang: Language) {
  const pl = lang === "pl",
    l = labels(lang);
  const pages = new Set(r.pages.map((p) => p.url));
  const host = new Set(r.pages.map((p) => new URL(p.url).host));
  const tabs = r.pages.reduce((n, p) => n + p.focusSequence.length, 0);
  const focus = new Map<string, string>();
  const key = (url: string, step: string | undefined, selector: string) =>
    JSON.stringify([url, step, selector]);
  for (const p of r.pages)
    for (const e of p.focusSequence)
      if (e.name) focus.set(key(p.url, p.journeyStep, e.selector), e.name);
  const fixes = new Map(r.fixes.map((f) => [f.findingId, f]));
  const categories = levels.map((level) => ({
    level,
    items: groups(r.findings, level),
  }));
  const first = categories.find((c) => c.items.length);
  const shortcut = first?.items[0][0];
  const priority = first?.items[0] ?? [];
  const lead = shortcut ? guidance(shortcut, lang)[0] : "";
  const pagesWithPriority = new Set(priority.map((item) => item.url)).size;
  const scale = categories
    .map(
      ({ level }) =>
        `<a class="${level}" href="#${level}"><span class="label">${glyph(level)}${l[level]}</span><b>${r.summary[level]}</b></a>`,
    )
    .join("");
  const sections = await Promise.all(
    categories.map(async ({ level, items }) => {
      const boxes = await Promise.all(
        items.map(async (group) => {
          const f = group[0];
          const [title, advice] = guidance(f, lang);
          const entries = await Promise.all(
            group.map((item, index) =>
              location(
                item,
                lang,
                out,
                focus.get(key(item.url, item.journeyStep, item.selector)),
                fixes.get(item.id),
                index < pictured,
              ),
            ),
          );
          return `<details class="box ${level}"${f === shortcut ? " open" : ""}><summary>${esc(title)}<small>${places(group.length, lang)}</small></summary>
 <div class="body">
 <p class="advice">${esc(advice)}</p>
 <ul class="locations">${entries[0]}</ul>
 ${entries.length > 1 ? `<details class="more"><summary>${l.more} (${entries.length - 1})</summary><ul class="locations">${entries.slice(1).join("")}</ul></details>` : ""}
 </div></details>`;
        }),
      );
      return `<section id="${level}" class="${level}" tabindex="-1"><h2>${glyph(level)}${l[level]} <span class="number">${r.summary[level]}</span></h2>
 <p class="subtitle">${items.length ? l.about[level] : pl ? "Brak wyników w tej kategorii." : "No items in this category."}</p>${boxes.join("")}</section>`;
    }),
  );
  const site = pages.size === 1 ? [...pages][0] : [...host].join(", ");
  const n = priority.length;
  const spread = pl
    ? n === 1
      ? "W jednym miejscu."
      : `W ${n} miejscach ${pagesWithPriority === 1 ? "na jednej stronie" : "na " + pagesWithPriority + " stronach"}.`
    : `${places(n, lang)} on ${count(pagesWithPriority, lang, ["", "", ""], ["page", "pages"])}.`;
  const limited = r.warnings.length || !pages.size;
  const facts = [
    count(pages.size, lang, ["strona", "strony", "stron"], ["page", "pages"]),
    count(
      r.pages.length,
      lang,
      ["widok", "widoki", "widoków"],
      ["view", "views"],
    ),
    count(
      tabs,
      lang,
      ["krok Tab", "kroki Tab", "kroków Tab"],
      ["Tab step", "Tab steps"],
    ),
  ].join(", ");
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${l.title}: ${esc(site)}</title>
 <style>${styles}</style>
 <header id="top">${logo}<a href="#scope">${l.scope}</a></header>
 <main><h1>${l.title}</h1>
 <p class="subline"><strong>${esc(site)}</strong>: ${facts}</p>
 ${limited ? `<div class="warning"><h2>${pl ? "Skan niepełny" : "Incomplete scan"}</h2><p>${pl ? "Nie udało się wykonać wszystkich testów. Liczby dotyczą zakończonych etapów." : "Some tests could not run. Counts refer to completed checks."}</p>${r.warnings.map((x) => "<p>" + esc(x) + "</p>").join("")}</div>` : ""}
 <nav class="scale" aria-label="${pl ? "Wyniki według pewności" : "Results by certainty"}">${scale}</nav>
 <div class="quick"><h2>${pl ? "Od czego zacząć" : "Where to start"}</h2>
 ${shortcut ? `<p><strong>${esc(lead.replace(/\.$/, ""))}.</strong> ${spread}</p><a href="#${shortcut.certainty}">${pl ? "Zobacz, co zrobić" : "See what to do"}</a>` : `<p>${limited ? (pl ? "Powtórz skan po sprawdzeniu adresu strony." : "Check the URL and repeat the scan.") : pl ? "Nie wykryto problemów automatycznie. Sprawdź najważniejsze czynności ręcznie, używając tylko klawiatury." : "No issues detected automatically. Try the main tasks using only your keyboard."}</p>`}
 </div>
 ${sections.join("")}
 ${coverage(r, lang)}
 </main><footer><span>${pl ? "Automatyczne testy obejmują tylko część kryteriów. Potrzebna jest też ocena człowieka." : "Automated checks cover only part of the criteria. Human review is also needed."}</span><a href="#top">${pl ? "Wróć na górę" : "Back to top"}</a></footer></html>`;
}
