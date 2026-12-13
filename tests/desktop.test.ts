import { test, expect } from "bun:test";
import { desktop, address } from "../packages/desktop/server";
import { chromium } from "playwright-core";
import { join, resolve } from "node:path";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import axe from "axe-core";
import {
  panelStatePath,
  serverConfigPath,
  type Os,
} from "../packages/platform";
import { realTools } from "../packages/mcp/install";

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

async function wcag(page: import("playwright-core").Page) {
  await page.evaluate(axe.source);
  return page.evaluate(async () =>
    (
      await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      })
    ).violations.map((v) => [v.id, v.nodes[0].html]),
  );
}

test("assistants card connects detected harnesses from the keyboard", async () => {
  const top = resolve(".fokus/desktop-assistants");
  rmSync(top, { recursive: true, force: true });
  const home = join(top, "Jan Łukasz");
  mkdirSync(join(home, ".cursor"), { recursive: true });
  const program = join(top, "fokus-source");
  writeFileSync(program, "program");
  const os: Os = {
    platform: process.platform,
    home,
    env: {
      HOME: home,
      USERPROFILE: home,
      APPDATA: join(home, "AppData", "Roaming"),
      LOCALAPPDATA: join(home, "AppData", "Local"),
      XDG_DATA_HOME: join(home, ".local", "share"),
      XDG_CONFIG_HOME: join(home, ".config"),
      PATH: "",
    },
  };
  const cursorFile = join(home, ".cursor", "mcp.json");
  const server = desktop({
    root: join(top, "raporty"),
    openFolder: () => {},
    assistants: {
      os,
      tools: realTools(os),
      source: { kind: "binary", path: program },
    },
  });
  const plain = desktop({ root: join(top, "raporty"), openFolder: () => {} });
  const browser = await chromium.launch({
    executablePath: process.env.FOKUS_BROWSER,
  });
  try {
    const page = await browser.newPage();
    await page.goto(plain.url.href);
    await page.getByRole("heading", { name: "Sprawdź, jak stronę" }).waitFor();
    expect(await page.locator("#assistants-open").isHidden()).toBe(true);
    expect((await fetch(new URL("asystenci", plain.url))).status).toBe(404);

    await page.goto(server.url.href);
    await page.getByRole("heading", { name: "Asystenci AI" }).waitFor();
    const cursor = page.getByRole("checkbox", { name: "Cursor" });
    expect(await cursor.isChecked()).toBe(true);
    const field = page.getByLabel("Sklepy, które asystent może skanować");
    await field.fill("a b");
    await field.press("Tab");
    await page.keyboard.press("Enter");
    await page.getByRole("alert").filter({ hasText: "Wpisz adres" }).waitFor();
    await field.fill("sklep.pl");
    await page.getByRole("button", { name: "Podłącz Fokusa" }).click();
    await page
      .locator("#assistant-result")
      .filter({ hasText: "Cursor: podłączono" })
      .waitFor();
    expect(
      JSON.parse(readFileSync(cursorFile, "utf8")).mcpServers.fokus.command,
    ).toContain("Jan Łukasz");
    expect(
      JSON.parse(readFileSync(serverConfigPath(os), "utf8")).domains,
    ).toContain("www.sklep.pl");
    expect(
      await page.getByRole("button", { name: "Zamknij" }).isVisible(),
    ).toBe(true);
    expect(await wcag(page)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 780 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);

    await page.reload();
    await page.locator("#assistants-open").waitFor();
    expect(await page.locator("#assistants").isHidden()).toBe(true);
    await page.getByRole("button", { name: "Podłącz asystentów AI" }).click();
    await page.locator("#assistants").waitFor();
    expect(await field.inputValue()).toContain("www.sklep.pl");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe(
      "assistants-title",
    );

    writeFileSync(panelStatePath(os), "{}");
    await page.reload();
    await page.getByRole("heading", { name: "Asystenci AI" }).waitFor();
    await page.getByRole("button", { name: "Nie teraz" }).click();
    expect(await page.locator("#assistants").isHidden()).toBe(true);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe(
      "assistants-open",
    );
    await page.waitForLoadState("networkidle");
    expect(
      JSON.parse(readFileSync(panelStatePath(os), "utf8")).assistants,
    ).toBe("dismissed");
  } finally {
    await browser.close();
    await server.close();
    await plain.close();
  }
}, 60000);
