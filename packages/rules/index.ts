import axe from "axe-core";
import pl from "axe-core/locales/pl.json" with { type: "json" };
import type { Handle } from "../engine";
import { make, propose, type Finding, type Fix } from "../core";

declare global {
  interface Window {
    axe: typeof axe;
    fokusOriginal?: WeakMap<Element, string>;
  }
}
const tags = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22a",
  "wcag22aa",
];
function criteria(tags: string[]) {
  return tags
    .filter((t) => /^wcag\d{3,4}$/.test(t))
    .map((t) => t.slice(4).replace(/^(\d)(\d)(\d+)$/, "$1.$2.$3"));
}
export const axeCoverage = axe.getRules(tags).flatMap((r) => criteria(r.tags));

export async function rules(h: Handle) {
  const { page } = h,
    url = page.url();
  const out: Finding[] = [];
  // Accessibility checks can leave empty inline style attributes behind.
  // The approval queue must compare against the original CMS markup.
  await page.evaluate(() => {
    window.fokusOriginal = new WeakMap();
    for (const e of document.querySelectorAll(
      "[data-fokus-src] :is(a,h1,h2,h3,h4,h5,h6)",
    )) {
      window.fokusOriginal.set(e, e.outerHTML.slice(0, 600));
    }
  });
  await page.evaluate(axe.source);
  const axeResults = await page.evaluate(async (tags) => {
    const { violations, incomplete } = await window.axe.run(document, {
      runOnly: { type: "tag", values: tags },
      resultTypes: ["violations", "incomplete"],
    });
    return { violations, incomplete };
  }, tags);
  for (const group of ["violations", "incomplete"] as const) {
    for (const r of axeResults[group])
      for (const n of r.nodes) {
        const label =
          (pl.rules as Record<string, { help: string }>)[r.id]?.help ??
          "Sprawdź regułę axe " + r.id;
        out.push(
          make(
            url,
            "axe:" + r.id,
            n.target.flat().join(" >>> "),
            criteria(r.tags),
            group === "violations" ? "confirmed" : "needs-review",
            [label, r.help],
            {
              severity: n.impact ?? "moderate",
              evidence: { html: n.html.slice(0, 600), note: n.failureSummary },
            },
          ),
        );
      }
  }
  const view = page.viewportSize()!;
  // Responsive scripts react to resize on the next frames.
  const frames = () =>
    page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  try {
    await page.setViewportSize({ ...view, width: 320 });
    await frames();
    const wide = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll("body *")]
        .filter((e) => {
          const s = getComputedStyle(e);
          return (
            e.scrollWidth > e.clientWidth + 1 &&
            (e === document.documentElement ||
              (e.clientWidth >= 280 && s.overflowX !== "visible"))
          );
        })
        .map(window.fokusSelector),
    );
    for (const sel of wide)
      out.push(
        make(url, "layout:reflow", sel, ["1.4.10"], "likely", [
          "Przy szerokości 320 px treść wykracza poza kontener.",
          "Content overflows at 320 CSS pixels.",
        ]),
      );
  } finally {
    await page.setViewportSize(view);
    await frames();
  }
  const clipped = await page.evaluate(() => {
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>("body *"),
    ).filter((e) => e.textContent?.trim());
    const cuts = () =>
      nodes.filter((e) => {
        const s = getComputedStyle(e);
        return (
          e.clientWidth &&
          e.clientHeight &&
          ((/hidden|clip/.test(s.overflowY) &&
            e.scrollHeight > e.clientHeight) ||
            (/hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth))
        );
      });
    const before = new Set(cuts()),
      style = document.createElement("style");
    const inspect = () =>
      cuts()
        .filter((e) => !before.has(e))
        .map(window.fokusSelector);
    const sizes = nodes.map((e) => parseFloat(getComputedStyle(e).fontSize));
    const old = nodes.map((e) => e.getAttribute("style"));
    try {
      style.textContent =
        "* {line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}";
      document.head.append(style);
      const spacing = inspect();
      style.remove();
      nodes.forEach((e, i) =>
        e.style.setProperty("font-size", sizes[i] * 2 + "px", "important"),
      );
      return { spacing, zoom: inspect() };
    } finally {
      style.remove();
      nodes.forEach((e, i) =>
        old[i] === null
          ? e.removeAttribute("style")
          : e.setAttribute("style", old[i]!),
      );
    }
  });
  for (const sel of clipped.spacing)
    out.push(
      make(url, "layout:text-spacing", sel, ["1.4.12"], "likely", [
        "Po zwiększeniu odstępów tekst jest ucięty.",
        "Text clipped after changing spacing.",
      ]),
    );
  for (const sel of clipped.zoom)
    out.push(
      make(url, "layout:zoom", sel, ["1.4.4"], "likely", [
        "Tekst ucięty przy powiększeniu 200%.",
        "Text clipped at 200% size.",
      ]),
    );
  const headings = await page.evaluate(() => {
    let previous = 0;
    // Hidden headings are not part of the outline that assistive technology reads.
    const shown = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(
      (e) =>
        e.getClientRects().length &&
        getComputedStyle(e).visibility !== "hidden" &&
        !e.closest("[aria-hidden=true],[hidden]"),
    );
    return shown.flatMap((e) => {
      const level = Number(e.localName[1]),
        expected = previous + 1;
      previous = level;
      return level > expected
        ? [{ selector: window.fokusSelector(e), expected }]
        : [];
    });
  });
  for (const item of headings)
    out.push(
      make(
        url,
        "structure:heading-level",
        item.selector,
        ["1.3.1"],
        "needs-review",
        ["Sprawdź pominięty poziom nagłówka.", "Check skipped heading level."],
        { evidence: { note: String(item.expected) } },
      ),
    );
  return out;
}

export async function attribute(h: Handle, findings: Finding[]) {
  const fixes: Fix[] = [];
  const data = await h.page.evaluate(
    (selectors) =>
      selectors.map((sel) => {
        const e = window.fokusFind(sel);
        if (!e) return null;
        const slug =
          e instanceof HTMLAnchorElement && /^https?:$/.test(e.protocol)
            ? e.pathname
                .split("/")
                .filter(Boolean)
                .pop()
                ?.replace(/[-_]+/g, " ")
            : undefined;
        const label =
          e.getAttribute("title") ||
          slug?.replace(/^./, (letter) => letter.toUpperCase());
        return {
          html: window.fokusOriginal?.get(e) ?? e.outerHTML.slice(0, 600),
          ref: e.closest("[data-fokus-src]")?.getAttribute("data-fokus-src"),
          label,
          text: e.textContent ?? "",
          readonly: !!document.querySelector("[data-fokus-readonly]"),
        };
      }),
    findings.map((f) => f.selector),
  );
  findings.forEach((f, i) => {
    const d = data[i];
    if (!d) return;
    f.evidence.html ??= d.html;
    if (
      !d.ref ||
      !/^wp:(attachment|post|menu-item):\d+(:content|:excerpt)?$/.test(d.ref)
    )
      return;
    f.source = "content";
    f.sourceRef = d.ref;
    if (d.readonly) return;
    let fix: Fix | undefined;
    const field = d.ref.endsWith(":excerpt") ? "post_excerpt" : "post_content";
    if (
      f.ruleId === "structure:heading-level" &&
      d.ref.startsWith("wp:post:") &&
      /<\/h\d>$/.test(d.html)
    ) {
      fix = propose(
        f,
        "heading-level",
        field,
        d.html,
        d.html.replace(/<(\/?)h\d/g, "<$1h" + f.evidence.note),
        "rule",
      );
    }
    if (f.ruleId === "axe:link-name" && !d.text.trim() && d.label) {
      const label = d.label.replace(/[<>&$\[\]]/g, "").trim();
      if (
        label &&
        d.ref.startsWith("wp:post:") &&
        /^<a [^>]+>\s*<\/a>$/.test(d.html)
      ) {
        fix = propose(
          f,
          "link-name",
          field,
          d.html,
          d.html.replace(/>\s*<\/a>$/, ">" + label + "</a>"),
          "rule",
        );
      }
      if (label && d.ref.startsWith("wp:menu-item:"))
        fix = propose(f, "link-name", "post_title", d.text, label, "rule");
    }
    if (fix) fixes.push(fix);
  });
  return fixes;
}
