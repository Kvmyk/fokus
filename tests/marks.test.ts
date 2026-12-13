import { test, expect, beforeAll, afterAll } from "bun:test";
import { configSchema, make } from "../packages/core";
import { Driver, mark } from "../packages/engine";

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    const name = new URL(req.url).pathname.slice(1);
    if (!/^[a-z]+\.html$/.test(name)) return new Response("", { status: 404 });
    return new Response(Bun.file("fixtures/" + name));
  },
});
let driver: Driver;
beforeAll(async () => {
  driver = await Driver.launch(
    configSchema.parse({ domains: [server.url.host] }),
    server.url.href,
  );
});
afterAll(async () => {
  server.stop(true);
  await driver?.close();
});
const out = ".fokus/marks";

/** Width and height from the frame header of a baseline or progressive JPEG. */
function jpegSize(b: Uint8Array) {
  expect([b[0], b[1]]).toEqual([0xff, 0xd8]);
  for (let i = 2; i < b.length;) {
    const marker = b[i + 1],
      length = (b[i + 2] << 8) | b[i + 3];
    if (marker >= 0xc0 && marker <= 0xc2)
      return {
        height: (b[i + 5] << 8) | b[i + 6],
        width: (b[i + 7] << 8) | b[i + 8],
      };
    i += 2 + length;
  }
  throw Error("No JPEG frame header");
}

test("marked screenshots show the element in context and close up", async () => {
  const h = await driver.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await h.goto(server.url + "long.html");
    const target = await h.page.evaluate(() => {
      const e = document.querySelectorAll("a")[20];
      return { sel: window.fokusSelector(e), width: e.offsetWidth };
    });
    const url = h.page.url();
    const link = make(
      url,
      "axe:link-name",
      target.sel,
      ["2.4.4"],
      "confirmed",
      ["Link", "Link"],
    );
    const same = make(
      url,
      "axe:color-contrast",
      target.sel,
      ["1.4.3"],
      "likely",
      ["Kontrast", "Contrast"],
    );
    const page = make(url, "layout:reflow", "html", ["1.4.10"], "likely", [
      "Strona",
      "Page",
    ]);
    const hidden = make(url, "axe:image-alt", "#missing", ["1.1.1"], "likely", [
      "Brak",
      "Missing",
    ]);
    await mark(h, [link, same, page, hidden], out);

    expect(link.evidence.overview).toMatch(/^shots\/[a-f0-9]+-\d+\.jpg$/);
    expect(link.evidence.zoom).toMatch(/^shots\/[a-f0-9]+-\d+-zoom\.jpg$/);
    // One element, one pair of screenshots.
    expect(same.evidence.overview).toBe(link.evidence.overview);
    expect(page.evidence.overview).toBeUndefined();
    expect(hidden.evidence.overview).toBeUndefined();

    const overview = jpegSize(
      await Bun.file(out + "/" + link.evidence.overview).bytes(),
    );
    expect(overview.width).toBeLessThan(1280);
    expect(overview.width / overview.height).toBeCloseTo(1280 / 800, 1);
    const zoom = jpegSize(
      await Bun.file(out + "/" + link.evidence.zoom).bytes(),
    );
    expect(zoom.width).toBeGreaterThan(target.width * 2);

    // The page is left as it was found.
    expect(
      await h.page.evaluate(() => [
        !!document.querySelector("fokus-mark"),
        scrollX,
        scrollY,
      ]),
    ).toEqual([false, 0, 0]);
  } finally {
    await h.close();
  }
}, 30000);
