import { PNG } from "pngjs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  hash,
  make,
  protectedPath,
  type ElementInfo,
  type Finding,
} from "../core";
import type { Handle } from "../engine";

export function changed(a: Buffer, b: Buffer) {
  const p = PNG.sync.read(a),
    q = PNG.sync.read(b);
  if (p.width !== q.width || p.height !== q.height) return true;
  let pixels = 0;
  for (let i = 0; i < p.data.length; i += 4) {
    if (
      [0, 1, 2].some((j) => Math.abs(p.data[i + j] - q.data[i + j]) >= 32) &&
      ++pixels >= 8
    )
      return true;
  }
  return false;
}

/** Composite widgets move focus with arrow keys, so only one member is a Tab stop. */
const composite =
  "[role=tablist],[role=menu],[role=menubar],[role=radiogroup],[role=listbox],[role=tree],[role=treegrid],[role=grid],[role=toolbar]";
/** Tab presses allowed inside one embedded frame before reporting a likely trap. */
const frameLimit = 50;

async function candidates(h: Handle) {
  const tree = await h.axTree();
  const ids = tree.nodes
    .filter(
      (n) =>
        !n.ignored &&
        /^(button|link|checkbox|combobox|textbox|radio|switch|slider|tab|menuitem)$/.test(
          n.role?.value,
        ) &&
        n.backendDOMNodeId,
    )
    .map((n) => n.backendDOMNodeId!);
  await h.cdp.send("DOM.getDocument", { depth: 0 });
  const { nodeIds } = await h.cdp.send("DOM.pushNodesByBackendIdsToFrontend", {
    backendNodeIds: ids,
  });
  const ax: string[] = [];
  for (const nodeId of nodeIds.filter(Boolean)) {
    try {
      const { object } = await h.cdp.send("DOM.resolveNode", {
        nodeId,
        objectGroup: "candidates",
      });
      const { result } = await h.cdp.send("Runtime.callFunctionOn", {
        objectId: object.objectId,
        functionDeclaration: "function(){return window.fokusSelector(this)}",
        returnByValue: true,
      });
      if (result.value) ax.push(result.value);
    } catch {
      /* Element disappeared before inspection. */
    }
  }
  await h.cdp.send("Runtime.releaseObjectGroup", { objectGroup: "candidates" });
  return h.page.evaluate(
    ({ ax, composite }) => {
      const set = new Set(ax);
      return [...document.querySelectorAll<HTMLElement>("body *")].flatMap(
        (e) => {
          // aria-hidden marks a deliberately hidden copy, e.g. a native select replaced by a custom widget.
          if (
            !e.getClientRects().length ||
            e.matches(":disabled,[aria-disabled=true]") ||
            e.closest("[inert],[aria-hidden=true]") ||
            getComputedStyle(e).visibility !== "visible"
          )
            return [];
          const sel = window.fokusSelector(e);
          const pointer =
            getComputedStyle(e).cursor === "pointer" &&
            getComputedStyle(e.parentElement!).cursor !== "pointer";
          if (
            !set.has(sel) &&
            !e.matches(
              "a[href],button,input,select,textarea,[onclick],[role=button]",
            ) &&
            (!pointer || e.closest("label,a,button"))
          )
            return [];
          // Radio buttons with one name and members of a composite widget share a single Tab stop.
          const widget = e.parentElement?.closest(composite);
          const group =
            e instanceof HTMLInputElement && e.type === "radio" && e.name
              ? "radio:" +
                (e.form ? window.fokusSelector(e.form) : "") +
                ":" +
                e.name
              : widget
                ? "widget:" + window.fokusSelector(widget)
                : "";
          // A part of a focusable control is reached together with that control.
          const host = e.parentElement?.closest<HTMLElement>(
            "a[href],button,input,select,textarea,summary,[tabindex]",
          );
          const owner =
            host && host.tabIndex >= 0 ? window.fokusSelector(host) : "";
          return [{ sel, tab: e.tabIndex >= 0, group, owner }];
        },
      );
    },
    { ax, composite },
  );
}

export async function walk(
  h: Handle,
  out: string,
  step = "",
  onFocus?: (steps: number) => void,
) {
  const { page } = h,
    url = page.url(),
    view = page.viewportSize()!;
  const findings: Finding[] = [],
    sequence: ElementInfo[] = [];
  const controls = await candidates(h),
    seen = new Set<string>(),
    seenGroups = new Set<string>();
  const groupOf = new Map(controls.map((c) => [c.sel, c.group]));
  const skipped = (c: (typeof controls)[number]) =>
    seen.has(c.sel) ||
    (!!c.group && seenGroups.has(c.group)) ||
    (!!c.owner && seen.has(c.owner));
  const prefix = hash(JSON.stringify([url, step, view])).slice(0, 16);
  await mkdir(join(out, "focus"), { recursive: true });
  await page.evaluate(() => {
    const e = document.createElement("span");
    e.tabIndex = -1;
    document.body.prepend(e);
    e.focus();
    e.remove();
    window.scrollTo(0, 0);
  });
  let complete = false,
    framed = 0,
    lastTop: number | undefined;
  for (let i = 0; i < h.config.maxTabs; i++) {
    await h.pressKey("Tab");
    const focus = await h.focusedElement();
    if (!focus) {
      complete = true;
      break;
    }
    const { frame, ...info } = focus;
    const { selector: sel, rect: r } = info;
    const last = sequence.at(-1);
    sequence.push(info);
    onFocus?.(sequence.length);
    const same = last?.selector === sel;
    // Inside an embedded frame the outer element stays focused while Tab moves between the frame's controls.
    framed = frame && same ? framed + 1 : 0;
    const stuck =
      !frame &&
      sequence.length >= 4 &&
      sequence.slice(-4).every((e) => e.selector === sel);
    const loop = [2, 3, 4, 5].some(
      (n) =>
        sequence.length >= 2 * n &&
        sequence
          .slice(-n)
          .every(
            (e, j) =>
              e.selector === sequence[sequence.length - 2 * n + j].selector,
          ) &&
        new Set(sequence.slice(-n).map((e) => e.selector)).size > 1,
    );
    if (stuck || loop || framed >= frameLimit) {
      findings.push(
        make(
          url,
          "kbd:focus-trap",
          sel,
          ["2.1.2"],
          stuck ? "confirmed" : "likely",
          [
            "Fokus utknął podczas przechodzenia klawiszem Tab.",
            "Focus is trapped during Tab navigation.",
          ],
          {
            evidence: {
              focusSequence: sequence.slice(-10),
              ...(stuck || loop
                ? {}
                : {
                    note:
                      "Fokus pozostał w osadzonej ramce przez " +
                      framed +
                      " naciśnięć Tab. / Focus stayed inside an embedded frame for " +
                      framed +
                      " Tab presses.",
                  }),
            },
          },
        ),
      );
      break;
    }
    if (
      !same &&
      seen.has(sel) &&
      sel === sequence[0].selector &&
      !controls.some((c) => c.tab && !skipped(c))
    ) {
      complete = true;
      break;
    }
    seen.add(sel);
    const group = groupOf.get(sel);
    if (group) seenGroups.add(group);
    if (same) {
      info.screenshot = last.screenshot;
      continue;
    }
    const state = await page.evaluate(() => {
      const e = window.fokusActive()!,
        r = e.getBoundingClientRect();
      // Composed ancestry, so that controls inside shadow roots are compared correctly.
      const parent = (n: Node) =>
        n.parentNode instanceof ShadowRoot ? n.parentNode.host : n.parentNode;
      const holds = (a: Node, b: Node) => {
        for (let n: Node | null = b; n; n = parent(n)) if (n === a) return true;
        return false;
      };
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      let top = document.elementFromPoint(x, y);
      while (top?.shadowRoot) {
        const inner = top.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === top) break;
        top = inner;
      }
      let covered = false;
      for (
        let t: Node | null = top;
        t instanceof Element && !holds(t, e) && !holds(e, t);
        t = parent(t)
      ) {
        const b = t.getBoundingClientRect(),
          s = getComputedStyle(t);
        if (
          ["fixed", "sticky"].includes(s.position) &&
          Number(s.opacity) > 0 &&
          b.left <= r.left &&
          b.top <= r.top &&
          b.right >= r.right &&
          b.bottom >= r.bottom
        ) {
          covered = true;
          break;
        }
      }
      // Document coordinates: the page scrolls while focus moves.
      return { covered, top: r.top + scrollY };
    });
    if (
      lastTop !== undefined &&
      lastTop - state.top > Math.max(180, view.height * 0.35)
    )
      findings.push(
        make(
          url,
          "kbd:focus-order",
          sel,
          ["2.4.3"],
          "needs-review",
          [
            "Sprawdź duży skok fokusu w górę.",
            "Check a large backward focus jump.",
          ],
          { evidence: { focusSequence: [last!, info] } },
        ),
      );
    lastTop = state.top;
    // The scanner cannot see focus inside a frame, so it does not compare screenshots there.
    if (frame) continue;
    const x0 = Math.max(0, Math.floor(r.x) - 6),
      y0 = Math.max(0, Math.floor(r.y) - 6);
    const clip = {
      x: x0,
      y: y0,
      width: Math.min(view.width, Math.ceil(r.x + r.width) + 7) - x0,
      height: Math.min(view.height, Math.ceil(r.y + r.height) + 7) - y0,
    };
    if (clip.width <= 0 || clip.height <= 0) continue;
    const focused = await h.screenshot({ clip });
    info.screenshot = "focus/" + prefix + "-" + i + ".png";
    await writeFile(join(out, info.screenshot), focused);
    const evidence = { screenshot: info.screenshot };
    if (state.covered) {
      findings.push(
        make(
          url,
          "kbd:focus-obscured",
          sel,
          ["2.4.11"],
          "likely",
          [
            "Stały element zasłania fokus.",
            "A fixed or sticky element covers focus.",
          ],
          { evidence },
        ),
      );
      continue;
    }
    // Keep the viewport fixed while capturing the same area without focus.
    const scroll = await page.evaluate(() => {
      const state = { x: scrollX, y: scrollY };
      (window.fokusActive() as HTMLElement | null)?.blur();
      return state;
    });
    const blurred = await h.screenshot({ clip });
    const restored = await page.evaluate(
      ({ sel, scroll }) => {
        const el = window.fokusFind(sel) as HTMLElement | null;
        el?.focus({ preventScroll: true });
        return (
          !!el &&
          window.fokusActive() === el &&
          scroll.x === scrollX &&
          scroll.y === scrollY
        );
      },
      { sel, scroll },
    );
    if (restored && !changed(focused, blurred)) {
      await writeFile(join(out, info.screenshot + ".before.png"), blurred);
      findings.push(
        make(
          url,
          "kbd:focus-visible",
          sel,
          ["2.4.7"],
          "likely",
          [
            "Brak wyraźnej zmiany wyglądu po uzyskaniu fokusu.",
            "No clear visual change on focus.",
          ],
          { evidence },
        ),
      );
    }
  }
  for (const c of controls)
    if (!skipped(c) && (complete || !c.tab))
      findings.push(
        make(url, "kbd:unreachable", c.sel, ["2.1.1"], "likely", [
          "Element pominięty w sekwencji Tab.",
          "Control missing from the Tab sequence.",
        ]),
      );
  return {
    findings,
    sequence,
    truncated: !complete && sequence.length >= h.config.maxTabs,
  };
}

export async function modals(h: Handle, blocked: (name: string) => boolean) {
  const { page } = h,
    url = page.url();
  const out: Finding[] = [];
  if (
    protectedPath(url) ||
    (await page.locator("[data-fokus-readonly]").count())
  )
    return out;
  const triggers = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "[aria-haspopup],[aria-controls],.quick-view,.quick_view,.yith-wcqv-button",
      ),
    ]
      .filter((e) => {
        const target = document.getElementById(
          e.getAttribute("aria-controls") ?? "",
        );
        return (
          e.getClientRects().length &&
          !e.closest("form") &&
          (e.matches(
            '[aria-haspopup="dialog"],[aria-haspopup="true"],.quick-view,.quick_view,.yith-wcqv-button',
          ) ||
            target?.matches("dialog,[role=dialog],[role=alertdialog]"))
        );
      })
      .map(window.fokusSelector),
  );
  const dialog = page
    .locator(
      'dialog[open]:visible,[role="dialog"]:visible,[role="alertdialog"]:visible',
    )
    .first();
  for (const sel of triggers) {
    const trigger = page.locator(sel);
    if (
      (await dialog.isVisible()) ||
      !(await trigger.isVisible()) ||
      blocked(await trigger.ariaSnapshot()) ||
      blocked(
        await trigger.evaluate((e) =>
          [e.textContent, e.id, e.className, e.getAttribute("href")].join(" "),
        ),
      )
    )
      continue;
    await trigger.press("Enter");
    if (page.url() !== url) break;
    if (
      !(await dialog.isVisible()) &&
      !(await dialog.waitFor({ timeout: 600 }).then(
        () => true,
        () => false,
      ))
    )
      continue;
    const inside = () =>
      dialog.evaluate((d) => d.contains(document.activeElement));
    const issue = (id: string, labels: [string, string]) =>
      out.push(
        make(url, "modal:" + id, sel, ["2.4.3", "2.1.1"], "likely", labels),
      );
    if (!(await inside()))
      issue("entry", [
        "Fokus pozostał poza oknem.",
        "Focus did not enter the dialog.",
      ]);
    const limit = Math.min(
      h.config.maxTabs,
      (await dialog
        .locator("a,button,input,textarea,select,[tabindex]")
        .count()) + 2,
    );
    for (let i = 0; i < limit; i++) {
      await h.pressKey("Tab");
      // A native dialog can briefly hand focus to browser chrome at the end of its tab order.
      if (await page.evaluate(() => document.activeElement === document.body))
        await h.pressKey("Tab");
      if (!(await dialog.isVisible()) || !(await inside())) {
        issue("containment", [
          "Tab wychodzi poza okno.",
          "Tab escapes the dialog.",
        ]);
        break;
      }
    }
    await h.pressKey("Escape");
    await dialog.waitFor({ state: "hidden", timeout: 500 }).catch(() => {});
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    if (await dialog.isVisible()) {
      issue("escape", [
        "Escape nie zamyka okna.",
        "Escape does not close the dialog.",
      ]);
      break;
    }
    if ((await h.focusedElement())?.selector !== sel)
      issue("return", [
        "Fokus nie wraca na wyzwalacz.",
        "Focus did not return to the opener.",
      ]);
  }
  return out;
}

export async function formErrors(h: Handle) {
  const result = await h.page.evaluate(() => {
    const errors = [
      ...document.querySelectorAll<HTMLElement>(
        "[role=alert],.error,.woocommerce-error,.invalid-feedback,[aria-live]",
      ),
    ].filter((e) => e.getClientRects().length && e.innerText.trim());
    const live = errors.some(
      (e) =>
        e.matches("[role=alert],[aria-live]:not([aria-live=off])") ||
        e.contains(document.activeElement),
    );
    return [
      ...document.querySelectorAll(
        "input:invalid,textarea:invalid,select:invalid,[aria-invalid=true],.invalid input,.woocommerce-invalid input",
      ),
    ].map((e) => {
      const refs = (e.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent)
        .filter(Boolean);
      return {
        sel: window.fokusSelector(e),
        linked: refs.length > 0 || e.getAttribute("aria-invalid") === "true",
        announced: live || document.activeElement === e,
        note: [...refs, ...errors.map((x) => x.innerText)]
          .join(" ")
          .slice(0, 500),
      };
    });
  });
  return result.map((r) =>
    make(
      h.page.url(),
      "form:error",
      r.sel,
      ["3.3.1", "4.1.3"],
      r.linked && r.announced ? "needs-review" : "likely",
      [
        !r.linked
          ? "Brak powiązania błędu z polem."
          : !r.announced
            ? "Sprawdź ogłaszanie błędu."
            : "Oceń komunikat błędu.",
        !r.linked
          ? "Error not associated with field."
          : !r.announced
            ? "Check error announcement."
            : "Review error wording.",
      ],
      { evidence: { note: r.note } },
    ),
  );
}
