import { test, expect } from "bun:test";
import { desktop, address } from "../packages/desktop/server";
import { chromium } from "playwright-core";
import { join } from "node:path";
import axe from "axe-core";

test("desktop normalizes domains and rejects malformed or unsafe addresses", () => {
  expect(address(" sklep.pl/kontakt ").href).toBe("https://sklep.pl/kontakt");
  expect(address("localhost:8080").href).toBe("http://localhost:8080/");
  for (const value of [
    "",
    "https://",
    "file:///tmp/1",
    "user:password@example.org",
    "javascript:alert(1)",
    "ftp://example.org",
    "a b",
  ])
    expect(() => address(value)).toThrow();
});
test("desktop scan from the keyboard, report, demo, limits and cancellation", async () => {
  const root = ".fokus/desktop-test";
  let opened = "";
  const server = desktop({
    root,
    openFolder: (path) => {
      opened = path;
    },
  });
  const target = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      return new Response(Bun.file("fixtures/layout.html"));
    },
  });
  const browser = await chromium.launch({
    executablePath: process.env.FOKUS_BROWSER,
  });
  try {
    const page = await browser.newPage();
    const makeUrl = (path: string) => new URL(path, server.url);
    expect((await fetch(new URL("/", server.url))).status).toBe(404);
    expect(
      (
        await fetch(makeUrl("scan"), {
          method: "POST",
          headers: {
            origin: "https://other.invalid",
            "content-type": "application/json",
          },
          body: "{}",
        })
      ).status,
    ).toBe(403);
    await page.goto(server.url.href);
    const field = page.getByLabel("Adres strony");
    await field.fill("błąd");
    await field.press("Enter");
    await page.getByRole("alert").filter({ hasText: "Wpisz adres" }).waitFor();
    await field.fill(target.url.href);
    await field.press("Enter");
    const report = page.getByRole("link", { name: /Otwórz raport/ });
    await report.waitFor();
    const first = await report.getAttribute("href");
    expect(await page.locator("#site").textContent()).toContain(
      target.url.host,
    );
    expect(
      Number(await page.locator("#confirmed").textContent()),
    ).toBeGreaterThan(0);
    await page.getByText("Pokaż pliki raportu").click();
    await page.waitForLoadState("networkidle");
    expect(await Bun.file(join(opened, "report.json")).exists()).toBe(true);
    await page.getByText("Wypróbuj na przykładzie").click();
    await page
      .locator("#site")
      .filter({ hasText: "Przykładowy sklep" })
      .waitFor();
    expect(await report.getAttribute("href")).not.toBe(first);
    expect(await (await fetch(makeUrl(first!))).text()).toContain(
      "Raport dostępności",
    );
    await page.setViewportSize({ width: 320, height: 780 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await page.evaluate(axe.source);
    const issues = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => [v.id, v.nodes[0].html]),
    );
    expect(issues).toEqual([]);
    await page.getByText("Wypróbuj na przykładzie").click();
    await page.getByRole("button", { name: "Przerwij" }).click();
    await page.locator("#progress").waitFor({ state: "hidden" });
    expect(await field.isEnabled()).toBe(true);
    expect(await report.isVisible()).toBe(false);
  } finally {
    await browser.close();
    target.stop(true);
    await server.close();
  }
}, 45000);
