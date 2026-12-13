import { mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { configSchema, type Report } from "../core";
import { groups, guidance } from "../report/guidance";
import { scan } from "../cli/scan";
import ui from "./window.html" with { type: "text" };
import { address, hosts } from "./address";
import { panelStatePath, serverConfigPath, type Os } from "../platform";
import {
  apply,
  detect,
  harnessIds,
  normalizeDomains,
  plan,
  type HarnessId,
  type Source,
  type Tools,
} from "../mcp/install";
import { readJsonObject, writeAtomic } from "../mcp/files";
import { mcpConfigSchema } from "../mcp/domains";

const demo = `<!doctype html><html lang="pl"><meta charset="utf-8"><title>Przykładowy sklep</title>
<style>body{font:20px system-ui;margin:45px;color:#192f4b}button{padding:10px;font-size:inherit}button:focus{outline:none}p{color:#999}</style>
<main><h1>Przykładowy sklep</h1><h3>Torba płócienna</h3><p>Kolor zielony</p>
<button>Dodaj do ulubionych</button> <input type="search"><button>Szukaj</button></main></html>`;

export { address, hosts };

/** Plain-language reason for a failed scan, written for the shop owner. */
export function explain(message: string) {
  const redirect = message.match(
    /Redirect to a host outside the allowed list: (\S+)/,
  );
  if (redirect)
    return (
      "Strona przekierowuje na adres " +
      redirect[1] +
      ". Wpisz ten adres i uruchom skan ponownie."
    );
  const status = message.match(/\bHTTP (\d{3})\b/);
  if (status)
    return (
      "Serwer odpowiedział kodem " +
      status[1] +
      ". Sprawdź, czy ten adres otwiera się w zwykłej przeglądarce."
    );
  if (/ERR_NAME_NOT_RESOLVED/.test(message))
    return "Nie znaleziono takiej domeny. Sprawdź pisownię adresu.";
  if (/ERR_CERT|SSL|certificate/i.test(message))
    return "Strona ma nieprawidłowy certyfikat HTTPS, więc Fokus jej nie otworzył.";
  if (
    /ERR_CONNECTION|ERR_ADDRESS_UNREACHABLE|ERR_TIMED_OUT|Timeout/i.test(
      message,
    )
  )
    return "Strona nie odpowiada. Sprawdź połączenie z internetem i spróbuj ponownie za chwilę.";
  return "Nie udało się sprawdzić strony. Otwórz ją w przeglądarce i skopiuj pełny adres z paska adresu.";
}

type Result = {
  label: string;
  id: string;
  summary: Report["summary"];
  issues: [title: string, advice: string][];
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
  /** Connecting AI assistants. Without it the card stays hidden and its actions answer 404. */
  assistants?: { os: Os; tools: Tools; source?: Source };
};
type Remembered = "new" | "dismissed" | "connected";

export function desktop({
  root,
  openFolder,
  idleMs = 180000,
  assistants,
}: Settings) {
  const base = "/" + randomUUID() + "/";
  let state: State = { stage: "ready" };
  let job: AbortController | undefined;
  let lastUse = Date.now();
  let lastSite: URL | undefined;
  const folders = new Map<string, string>();

  function remembered(os: Os): Remembered {
    const read = readJsonObject(panelStatePath(os));
    const value = read.ok ? read.value.assistants : undefined;
    return value === "dismissed" || value === "connected" ? value : "new";
  }
  function remember(os: Os, value: Remembered) {
    const path = panelStatePath(os);
    const read = readJsonObject(path);
    writeAtomic(
      path,
      JSON.stringify(
        { ...(read.ok ? read.value : {}), assistants: value },
        null,
        2,
      ) + "\n",
    );
  }
  function savedDomains(os: Os) {
    const read = readJsonObject(serverConfigPath(os));
    const parsed = read.ok ? mcpConfigSchema.safeParse(read.value) : undefined;
    return parsed?.success ? parsed.data.domains : [];
  }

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
          domains: hosts(url),
          maxPages: 1,
          concurrency: 1,
        }),
        {
          out,
          signal,
          onProgress: (stage, tabs) => {
            if (stage !== "visited") state = { stage, tabs };
          },
        },
      );
      signal.throwIfAborted();
      if (!report.pages.length)
        throw Error(report.warnings.join("\n") || "unavailable");
      const id = randomUUID();
      folders.set(id, out);
      if (!example) lastSite = url;
      // Start with the most certain category that has results, as the report does.
      const issues =
        (["confirmed", "likely", "needs-review"] as const)
          .map((level) => groups(report.findings, level))
          .find((list) => list.length)
          ?.slice(0, 3)
          .map(([f]) => guidance(f, "pl")) ?? [];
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
                    : explain(message),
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
        if (action === "asystenci" && assistants) {
          const { os, tools } = assistants;
          const found = new Map(detect(os, tools).map((s) => [s.id, s.name]));
          return json({
            available: !!assistants.source,
            harnesses: [...found].map(([id, name]) => ({ id, name })),
            domains: [
              ...new Set([
                ...savedDomains(os),
                ...(lastSite ? hosts(lastSite) : []),
              ]),
            ],
            state: remembered(os),
          });
        }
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
        harnesses?: unknown;
        domains?: unknown;
      } | null;
      if (!data) return json({}, 400);
      if (action === "asystenci/ukryj" && assistants) {
        remember(assistants.os, "dismissed");
        return json({});
      }
      if (action === "asystenci" && assistants) {
        const { os, tools, source } = assistants;
        if (!source)
          return json(
            {
              error:
                "Brak pliku fokus.exe obok Fokus-Start.exe. Pobierz pełny pakiet Fokusa.",
            },
            409,
          );
        const ids = Array.isArray(data.harnesses)
          ? data.harnesses.filter((id): id is HarnessId =>
              harnessIds.includes(id),
            )
          : [];
        if (!ids.length)
          return json({ error: "Zaznacz co najmniej jeden program." }, 400);
        let domains: string[];
        try {
          domains = normalizeDomains(
            String(data.domains ?? "").split(/[\s,;]+/),
          );
        } catch (e) {
          return json({ error: (e as Error).message }, 400);
        }
        try {
          const outcomes = await apply(
            os,
            tools,
            plan(os, tools, { source, domains, only: ids }),
            source,
          );
          remember(os, "connected");
          return json({ outcomes });
        } catch (e) {
          return json(
            {
              error: "Nie udało się podłączyć Fokusa: " + (e as Error).message,
            },
            500,
          );
        }
      }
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
