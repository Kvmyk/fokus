import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { hash, type Finding } from "../core";
import type { Handle } from "./index";

/** Elements marked on one page state. Each one costs two screenshots. */
export const markLimit = 40;
/** Width of the reduced whole-viewport image, in pixels. */
const overviewWidth = 720;
/** Largest close-up, in pixels. Small elements are enlarged up to three times. */
const zoomBox = { width: 640, height: 360 };
const rank = { confirmed: 0, likely: 1, "needs-review": 2 };

/**
 * Screenshots the element of each finding twice: the viewport with the element marked, and a close-up.
 * The mark is a temporary element in the top layer. It is removed afterwards and the scroll position restored.
 */
export async function mark(
  h: Handle,
  findings: Finding[],
  out: string,
  step?: string,
) {
  const view = h.page.viewportSize()!;
  const prefix = hash(JSON.stringify([h.page.url(), step, view])).slice(0, 16);
  const order = [...findings].sort(
    (a, b) => rank[a.certainty] - rank[b.certainty],
  );
  const selectors = [...new Set(order.map((f) => f.selector))]
    .filter((s) => s && !/^(html|body|:root)$/.test(s))
    .slice(0, markLimit);
  if (!selectors.length) return;
  await mkdir(join(out, "shots"), { recursive: true });
  const start = await h.page.evaluate(() => [scrollX, scrollY]);
  const shots = new Map<string, { overview: string; zoom?: string }>();
  try {
    for (const [i, sel] of selectors.entries()) {
      try {
        const box = await h.page.evaluate(place, sel);
        if (!box) continue;
        await h.page.evaluate(ring, Math.min(1, overviewWidth / view.width));
        await h.page.evaluate(frame);
        const name = "shots/" + prefix + "-" + i;
        const overview = await h.capture(
          { x: 0, y: 0, width: view.width, height: view.height },
          Math.min(1, overviewWidth / view.width),
          70,
        );
        await writeFile(join(out, name + ".jpg"), overview);
        const shot: { overview: string; zoom?: string } = {
          overview: name + ".jpg",
        };
        // Room for the mark and some of the surroundings.
        const pad = Math.round(
          Math.min(80, Math.max(28, 0.3 * Math.max(box.width, box.height))),
        );
        const x0 = Math.max(0, Math.floor(box.x - pad)),
          y0 = Math.max(0, Math.floor(box.y - pad));
        const clip = {
          x: x0,
          y: y0,
          width: Math.min(view.width, Math.ceil(box.x + box.width + pad)) - x0,
          height:
            Math.min(view.height, Math.ceil(box.y + box.height + pad)) - y0,
        };
        // A close-up of half the screen adds nothing to the overview.
        if (
          clip.width > 0 &&
          clip.height > 0 &&
          clip.width * clip.height < (view.width * view.height) / 2
        ) {
          const scale = Math.max(
            1,
            Math.min(
              3,
              zoomBox.width / clip.width,
              zoomBox.height / clip.height,
            ),
          );
          await h.page.evaluate(ring, scale);
          await h.page.evaluate(frame);
          await writeFile(
            join(out, name + "-zoom.jpg"),
            await h.capture(clip, scale, 82),
          );
          shot.zoom = name + "-zoom.jpg";
        }
        shots.set(sel, shot);
      } catch {
        /* The element changed or disappeared. The finding keeps its text evidence. */
      }
    }
  } finally {
    await h.page
      .evaluate(([x, y]) => {
        document.querySelector("fokus-mark")?.remove();
        scrollTo({ left: x, top: y, behavior: "instant" });
      }, start)
      .catch(() => {});
  }
  for (const f of findings) {
    const shot = shots.get(f.selector);
    if (shot) Object.assign(f.evidence, shot);
  }
}

/** Runs in the page: waits until the browser has drawn the latest change. */
function frame() {
  return new Promise<void>((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  );
}

/**
 * Runs in the page: sets the width of the mark for a screenshot at the given scale, so that it has
 * the same thickness in every image. The Fokus focus ring: ink, signal yellow, ink. The rest of the page is dimmed.
 */
function ring(scale: number) {
  const e = document.querySelector("fokus-mark")?.shadowRoot
    ?.firstElementChild as HTMLElement | null;
  if (!e) return;
  const px = (n: number) => Math.max(1, n / scale).toFixed(2) + "px";
  const box = JSON.parse(e.dataset.box ?? "null");
  if (!box) return;
  const gap = 6 / scale;
  Object.assign(e.style, {
    left: box.x - gap + "px",
    top: box.y - gap + "px",
    width: box.width + 2 * gap + "px",
    height: box.height + 2 * gap + "px",
  });
  e.style.borderWidth = px(3);
  e.style.boxShadow = `0 0 0 ${px(4)} #ffd43b,0 0 0 ${px(6)} #14243b,0 0 0 200vmax rgba(20,36,59,.4)`;
}

/** Runs in the page: scrolls the element into view, draws the mark around it and returns its box. */
function place(sel: string) {
  const e = window.fokusFind(sel);
  if (!e) return null;
  let host = document.querySelector<HTMLElement>("fokus-mark");
  if (!host) {
    host = document.createElement("fokus-mark");
    // The top layer keeps the mark above sticky headers and open dialogs.
    host.setAttribute("popover", "manual");
    host.style.cssText =
      "all:initial;display:block;position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;z-index:2147483647";
    const ring = document.createElement("div");
    ring.style.cssText =
      "position:fixed;box-sizing:border-box;border:solid #14243b;border-radius:4px";
    host.attachShadow({ mode: "open" }).append(ring);
    document.documentElement.append(host);
    try {
      host.showPopover();
    } catch {
      /* Without popover support the fixed position and z-index still apply. */
    }
  }
  e.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  const r = e.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return null;
  const ring = host.shadowRoot!.firstElementChild as HTMLElement;
  ring.dataset.box = JSON.stringify({
    x: r.x,
    y: r.y,
    width: r.width,
    height: r.height,
  });
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}
