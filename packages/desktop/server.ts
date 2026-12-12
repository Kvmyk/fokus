import { mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { configSchema, type Report } from "../core";
import { groups, guidance } from "../report/guidance";
import { scan } from "../cli/scan";
import ui from "./window.html" with { type: "text" };

const demo = `<!doctype html><html lang="pl"><meta charset="utf-8"><title>Przykładowy sklep</title>
<style>body{font:20px system-ui;margin:45px;color:#192f4b}button{padding:10px;font-size:inherit}button:focus{outline:none}p{color:#999}</style>
<main><h1>Przykładowy sklep</h1><h3>Torba płócienna</h3><p>Kolor zielony</p>
<button>Dodaj do ulubionych</button> <input type="search"><button>Szukaj</button></main></html>`;

export function address(input: string) {
  const value = input.trim();
  const invalid =
    "Wpisz adres strony, na przykład sklep.pl lub https://sklep.pl/produkt.";
  if (!value || value.length > 2048 || /[\s\\]/.test(value))
    throw Error(invalid);
  let u: URL;
  try {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(value);
    u = new URL(
      value.includes("://") ? value : (local ? "http://" : "https://") + value,
    );
  } catch {
    throw Error(invalid);
  }
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    (!u.hostname.includes(".") && !["localhost", "[::1]"].includes(u.hostname))
  )
    throw Error(invalid);
  return u;
}

type Result = {
  label: string;
  id: string;
  summary: Report["summary"];
  issues: string[];
  partial: boolean;
};
type State = {
  stage:
    | "ready"
    | "loading"
    | "rules"
    | "keyboard"
    | "dialogs"
    | "report"
    | "done"
    | "error";
  tabs?: number;
  error?: string;
  result?: Result;
};
type Settings = {
  root: string;
  openFolder: (path: string) => void;
  idleMs?: number;
};

export function desktop({ root, openFolder, idleMs = 180000 }: Settings) {
  const base = "/" + randomUUID() + "/";
  let state: State = { stage: "ready" };
  let job: AbortController | undefined;
  let lastUse = Date.now();
  const folders = new Map<string, string>();

  async function run(url: URL, example: boolean, controller: AbortController) {
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort("timeout"), 300000);
    try {
      const site = example
        ? "Przykład"
        : url.hostname.replace(/[^a-z0-9.-]/gi, "_").slice(0, 55);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
      await mkdir(root, { recursive: true });
      const out = await mkdtemp(join(root, stamp + "-" + site + "-"));
      const report = await scan(
        url.href,
        configSchema.parse({
          domains: [url.host],
          maxPages: 1,
          concurrency: 1,
        }),
        {
          out,
          signal,
          onProgress: (stage, tabs) => {
            state = { stage, tabs };
          },
        },
      );
      signal.throwIfAborted();
      if (!report.pages.length) throw Error("unavailable");
      const id = randomUUID();
      folders.set(id, out);
      const issues = groups(report.findings, "confirmed")
        .slice(0, 3)
        .map(([f]) => guidance(f, "pl")[1]);
      state = {
        stage: "done",
        result: {
          label: example ? "Przykładowy sklep" : url.host + url.pathname,
          id,
          summary: report.summary,
          issues,
          partial: report.warnings.length > 0,
        },
      };
    } catch (e) {
      const message = String(e);
      state =
        signal.aborted && signal.reason !== "timeout"
          ? { stage: "ready" }
          : {
              stage: "error",
              error: signal.aborted
                ? "Skan trwał ponad 5 minut. Spróbuj sprawdzić krótszą podstronę."
                : /Executable doesn't exist|browserType.launch|Failed to launch/i.test(
                      message,
                    )
                  ? "Nie udało się uruchomić przeglądarki. Zainstaluj Microsoft Edge lub Google Chrome i uruchom Fokus ponownie."
                  : /EACCES|EPERM|ENOSPC/.test(message)
                    ? "Nie można zapisać raportu. Sprawdź wolne miejsce na dysku i dostęp do folderu."
                    : "Nie udało się sprawdzić strony. Otwórz ją w przeglądarce i skopiuj pełny adres po przekierowaniu, także z www, jeśli występuje.",
            };
    } finally {
      clearTimeout(timer);
      job = undefined;
      lastUse = Date.now();
    }
  }

  const headers = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  };
  const html = (body: string) =>
    new Response(body, {
      headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
    });
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    maxRequestBodySize: 16384,
    async fetch(req, srv) {
      const path = new URL(req.url).pathname;
      if (req.headers.get("host") !== srv.url.host)
        return new Response(null, { status: 403 });
      if (path === "/przyklad" && req.method === "GET") return html(demo);
      if (!path.startsWith(base)) return new Response(null, { status: 404 });
      const action = path.slice(base.length);
      lastUse = Date.now();
      if (req.method === "GET") {
        if (!action) return html(String(ui));
        if (action === "status") return json(state);
        const match = action.match(/^raport\/([0-9a-f-]+)$/);
        const dir = match && folders.get(match[1]);
        if (dir)
          return new Response(Bun.file(join(dir, "report.html")), {
            headers: {
              ...headers,
              "Content-Type": "text/html; charset=utf-8",
              "Content-Security-Policy":
                "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
            },
          });
        return new Response(null, { status: 404 });
      }
      if (
        req.method !== "POST" ||
        req.headers.get("origin") !== srv.url.origin ||
        req.headers.get("content-type") !== "application/json"
      )
        return json({}, 403);
      const data = (await req.json().catch(() => null)) as {
        address?: string;
        id?: string;
      } | null;
      if (!data) return json({}, 400);
      if (action === "stop") {
        job?.abort();
        return json({});
      }
      if (action === "folder") {
        const dir = data.id ? folders.get(data.id) : root;
        if (!dir) return json({}, 404);
        try {
          await mkdir(dir, { recursive: true });
          openFolder(dir);
          return json({});
        } catch {
          return json({ error: "Nie można otworzyć folderu raportów." }, 500);
        }
      }
      if (action !== "scan" && action !== "demo") return json({}, 404);
      if (job) return json(state, 409);
      let target: URL;
      try {
        target =
          action === "demo"
            ? new URL("/przyklad", srv.url)
            : address(typeof data.address === "string" ? data.address : "");
      } catch (e) {
        return json({ stage: "error", error: (e as Error).message }, 400);
      }
      if (target.host === srv.url.host && action !== "demo")
        return json(
          {
            stage: "error",
            error: "Wpisz adres sklepu zamiast adresu panelu Fokus.",
          },
          400,
        );
      job = new AbortController();
      state = { stage: "loading" };
      void run(target, action === "demo", job);
      return json(state);
    },
  });
  const interval = setInterval(() => {
    if (!job && Date.now() - lastUse > idleMs) close();
  }, 15000);
  function close() {
    clearInterval(interval);
    job?.abort();
    return server.stop(true);
  }
  return { url: new URL(base, server.url), close };
}
