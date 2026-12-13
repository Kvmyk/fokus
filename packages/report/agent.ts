import { redact, type Finding, type Fix, type Report } from "../core";
import { groups, guidance, type Language } from "./guidance";
import { count } from "./html";

/** Locations listed per problem. The full list stays in report.json. */
export const listed = 20;

const levels = ["confirmed", "likely", "needs-review"] as const;
const text = {
  pl: {
    title: "Poprawki dostępności",
    intro:
      "Ten plik przygotował skaner Fokus. Przekaż go asystentowi AI, który pracuje w repozytorium motywu lub sklepu, np. Claude Code albo Codex. Każda pozycja podaje adres strony, selektor CSS, fragment HTML i zrzuty z zaznaczonym elementem. Ścieżki do zrzutów są względne wobec folderu raportu.",
    rulesTitle: "Zasady pracy",
    rules: (site: string, fixes: boolean) => [
      "Popraw przyczynę w kodzie źródłowym: w szablonie, stylach, komponencie albo ustawieniach wtyczki. Nie dodawaj nakładek dostępności ani skryptów, które poprawiają stronę dopiero w przeglądarce.",
      "Selektory i HTML pochodzą z gotowej strony. Znajdź w repozytorium kod, który generuje dany element. Selektor może nie występować w kodzie dosłownie.",
      "Jeden błąd w szablonie często daje wiele miejsc. Popraw go raz w szablonie, a nie na każdej stronie osobno.",
      "Pozycje z części „Wykryte problemy” popraw. Pozycje „Prawdopodobne problemy” i „Do sprawdzenia” najpierw zweryfikuj opisanym testem. Jeśli problemu nie ma, pomiń pozycję i napisz dlaczego.",
      "Nie zmieniaj działania koszyka, kasy, płatności ani konta klienta. Zmieniaj tylko oznaczenia, kolejność elementów i wygląd.",
      "Nie zmieniaj bezpośrednio treści zapisanych w bazie sklepu, np. opisów obrazów, nazw pozycji menu i treści wpisów. Wypisz proponowane zmiany dla człowieka." +
        (fixes
          ? " Propozycje oznaczone poniżej człowiek zatwierdza we wtyczce Fokus w WordPressie."
          : ""),
      "Nie pisz w kodzie, komentarzach ani dokumentacji, że strona jest zgodna z WCAG lub EAA. Automatyczny skan nie daje podstaw do takiego stwierdzenia.",
      `Po zmianach uruchom skan ponownie z tymi samymi opcjami, np. \`fokus scan ${site} --out raport-po\`, i porównaj wyniki: \`fokus diff report.json raport-po/report.json\`.`,
    ],
    levels: {
      confirmed: [
        "Wykryte problemy",
        "Test wykazał konkretny problem. Popraw te miejsca.",
      ],
      likely: [
        "Prawdopodobne problemy",
        "Skaner zauważył sygnał problemu. Najpierw powtórz opisany test, potem popraw.",
      ],
      "needs-review": [
        "Do sprawdzenia",
        "Sam pomiar nie wystarcza do oceny. Popraw tylko miejsca, w których problem rzeczywiście występuje.",
      ],
    },
    places: ["miejsce", "miejsca", "miejsc"] as [string, string, string],
    rule: (id: string, wcag: string) =>
      `Reguła \`${id}\`, kryteria WCAG ${wcag}.`,
    step: "krok ścieżki",
    selector: "Selektor",
    result: "Wynik",
    note: "Uwagi",
    order: "Kolejność Tab",
    shots: "Zrzuty",
    overview: "strona",
    zoom: "zbliżenie",
    focus: "po naciśnięciu Tab",
    before: "bez fokusu",
    fix: "Propozycja do zatwierdzenia we wtyczce Fokus",
    more: (n: string) =>
      `Pominięto jeszcze ${n}. Pełna lista jest w pliku report.json.`,
    warnings: "Skan był niepełny",
    warningsNote:
      "Część testów się nie wykonała, więc lista może być niepełna.",
    none: "Skaner nie wykrył problemów automatycznie. Ten raport nie wskazuje niczego do poprawienia. Automatyczne testy obejmują jednak tylko część kryteriów.",
  },
  en: {
    title: "Accessibility fixes",
    intro:
      "This file was prepared by the Fokus scanner. Give it to an AI assistant working in the theme or store repository, such as Claude Code or Codex. Each item gives the page URL, a CSS selector, an HTML fragment and screenshots with the element marked. Screenshot paths are relative to the report folder.",
    rulesTitle: "Working rules",
    rules: (site: string, fixes: boolean) => [
      "Fix the cause in the source code: the template, styles, component or plugin settings. Do not add accessibility overlays or scripts that patch the page in the browser.",
      "Selectors and HTML come from the rendered page. Find the code in the repository that produces each element. The selector may not appear in the code literally.",
      "One template error often shows up in many places. Fix it once in the template, not on each page.",
      "Fix the items under “Detected problems”. Verify items under “Likely problems” and “To review” with the described test first. If there is no problem, skip the item and say why.",
      "Do not change how the cart, checkout, payment or customer account work. Change only markup, element order and appearance.",
      "Do not edit content stored in the store database directly, such as image descriptions, menu item names and post content. List the proposed changes for a person instead." +
        (fixes
          ? " A person approves the proposals marked below in the Fokus WordPress plugin."
          : ""),
      "Do not state in code, comments or documentation that the site conforms to WCAG or the EAA. An automated scan is no basis for such a claim.",
      `After the changes, run the scan again with the same options, for example \`fokus scan ${site} --out report-after\`, and compare: \`fokus diff report.json report-after/report.json\`.`,
    ],
    levels: {
      confirmed: [
        "Detected problems",
        "A test found a specific problem. Fix these places.",
      ],
      likely: [
        "Likely problems",
        "The scanner noticed a sign of a problem. Repeat the described test first, then fix.",
      ],
      "needs-review": [
        "To review",
        "Measurement alone is not enough. Fix only the places where the problem really exists.",
      ],
    },
    places: ["place", "places", "places"] as [string, string, string],
    rule: (id: string, wcag: string) => `Rule \`${id}\`, WCAG ${wcag}.`,
    step: "journey step",
    selector: "Selector",
    result: "Result",
    note: "Notes",
    order: "Tab order",
    shots: "Screenshots",
    overview: "page",
    zoom: "close-up",
    focus: "after pressing Tab",
    before: "without focus",
    fix: "Proposal for approval in the Fokus plugin",
    more: (n: string) => `${n} more not listed. See report.json for all.`,
    warnings: "Incomplete scan",
    warningsNote: "Some tests did not run, so this list may be incomplete.",
    none: "The scanner detected no problems automatically. This report lists nothing to fix. Automated tests cover only some criteria.",
  },
};

/** The working rules of agent.md, also used by the MCP prompt. */
export const workRules = (site: string, lang: Language, fixes: boolean) =>
  text[lang].rules(site, fixes);

/** One line of code. Backticks inside the value get a longer fence. */
function code(value: string, max = 300) {
  const line = value.replace(/\s+/g, " ").trim();
  const cut = line.length > max ? line.slice(0, max) + "…" : line;
  return cut.includes("`") ? "`` " + cut + " ``" : "`" + cut + "`";
}

function place(
  f: Finding,
  first: Finding,
  fix: Fix | undefined,
  lang: Language,
) {
  const t = text[lang],
    e = f.evidence;
  const step = f.journeyStep?.match(/^\d+/)?.[0];
  const lines = [
    `- **${f.url}**${step ? ` (${t.step} ${step})` : ""}`,
    `  - ${t.selector}: ${code(f.selector)}`,
  ];
  if (f.message[lang] !== first.message[lang])
    lines.push(`  - ${t.result}: ${f.message[lang]}`);
  if (e.html) lines.push(`  - HTML: ${code(redact(e.html))}`);
  if (e.note)
    lines.push(`  - ${t.note}: ${redact(e.note).replace(/\s+/g, " ")}`);
  const order = e.focusSequence
    ?.map((el) => el.name || el.selector)
    .join(" → ");
  if (order) lines.push(`  - ${t.order}: ${order}`);
  if (fix)
    lines.push(
      `  - ${t.fix}: ${code(fix.before || "∅")} → ${code(fix.after || "∅")}`,
    );
  const shots = [
    e.overview && `[${t.overview}](${e.overview})`,
    e.zoom && `[${t.zoom}](${e.zoom})`,
    e.screenshot && `[${t.focus}](${e.screenshot})`,
    e.screenshot &&
      f.ruleId === "kbd:focus-visible" &&
      `[${t.before}](${e.screenshot}.before.png)`,
  ].filter(Boolean);
  if (shots.length) lines.push(`  - ${t.shots}: ${shots.join(", ")}`);
  return lines.join("\n");
}

/** A Markdown task list for an AI assistant that fixes the problems in the site's code. */
export function agentBrief(r: Report, lang: Language) {
  const t = text[lang];
  const site = r.pages[0]?.url ?? r.findings[0]?.url ?? "URL";
  const fixes = new Map(r.fixes.map((f) => [f.findingId, f]));
  const out = [`# ${t.title}`, t.intro, `## ${t.rulesTitle}`];
  out.push(
    t
      .rules(site, r.fixes.length > 0)
      .map((rule, i) => `${i + 1}. ${rule}`)
      .join("\n"),
  );
  if (r.warnings.length)
    out.push(
      `## ${t.warnings}`,
      t.warningsNote,
      r.warnings.map((w) => "- " + w.replace(/\s+/g, " ")).join("\n"),
    );
  if (!r.findings.length) out.push(t.none);
  let number = 0;
  for (const level of levels) {
    const items = groups(r.findings, level);
    if (!items.length) continue;
    const [heading, note] = t.levels[level];
    out.push(
      `## ${heading} (${count(r.summary[level], lang, t.places, t.places.slice(0, 2) as [string, string])})`,
      note,
    );
    for (const group of items) {
      const first = group[0];
      const [title, advice] = guidance(first, lang);
      const message = first.message[lang];
      out.push(
        `### ${++number}. ${title.replace(/\.$/, "")}`,
        t.rule(first.ruleId, first.wcag.join(", ") || "-") +
          (message === title ? "" : " " + message),
        advice,
        group
          .slice(0, listed)
          .map((f) => place(f, first, fixes.get(f.id), lang))
          .join("\n"),
      );
      if (group.length > listed)
        out.push(
          t.more(
            count(
              group.length - listed,
              lang,
              t.places,
              t.places.slice(0, 2) as [string, string],
            ),
          ),
        );
    }
  }
  return out.join("\n\n") + "\n";
}
