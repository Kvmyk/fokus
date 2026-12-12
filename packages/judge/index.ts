import { z } from "zod";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  hash,
  make,
  propose,
  type Config,
  type Finding,
  type Fix,
} from "../core";
import type { Handle } from "../engine";
import { compactAlt, instructions, version } from "./prompts";
const altResponse = z.strictObject({
  problem: z.boolean(),
  description: z.string().max(100),
});

type Settings = NonNullable<Config["judge"]>;
export interface JudgeProvider {
  ask(prompt: string, data: string, images?: string[]): Promise<string>;
}
export const verdict = z.strictObject({
  problem: z.boolean(),
  certainty: z.enum(["likely", "needs-review"]),
  pl: z.string().min(1),
  en: z.string().min(1),
  suggestion: z.string().max(500),
});
export function redact(s: string) {
  return s
    .replace(/<(textarea|select)\b[^>]*>[\s\S]*?<\/\1>/gi, "[field]")
    .replace(/\svalue\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/gi, "[email]")
    .replace(/\+?\d[\d ().-]{6,}\d/g, "[phone]");
}
export class Provider implements JudgeProvider {
  calls = 0;
  readonly price: number;
  constructor(readonly settings: Settings) {
    const u = new URL(settings.endpoint);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (!local && (u.protocol !== "https:" || !settings.costPerCall))
      throw Error(
        "Zewnętrzne API wymaga HTTPS i costPerCall / External API requires HTTPS and costPerCall",
      );
    this.price = settings.costPerCall ?? 0;
    console.error(
      "AI → " +
        u.origin +
        " · HTML, tekst i obrazy mogą zawierać dane osobowe / Text and screenshots may contain personal data",
    );
  }
  async ask(prompt: string, data: string, images: string[] = []) {
    const s = this.settings;
    if (
      this.calls >= s.maxCalls ||
      (this.calls + 1) * this.price > s.maxCost + 1e-10
    )
      throw Error("Limit AI / AI budget");
    this.calls++;
    const key = process.env[s.keyEnv];
    const anthropic = s.provider === "anthropic";
    const ollama = s.provider === "ollama";
    const compact = ollama && prompt === instructions ? compactAlt(data) : null;
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (anthropic) {
      headers["anthropic-version"] = "2023-06-01";
      headers["x-api-key"] = key ?? "";
    } else if (key) headers.authorization = "Bearer " + key;
    const user = {
      role: "user",
      content: [
        { type: "text", text: data },
        ...images.map((img) =>
          anthropic
            ? {
                type: "image",
                source: { type: "base64", media_type: "image/png", data: img },
              }
            : {
                type: "image_url",
                image_url: { url: "data:image/png;base64," + img },
              },
        ),
      ],
    };
    const result = await fetch(s.endpoint, {
      method: "POST",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(ollama ? 120000 : 45000),
      body: JSON.stringify(
        ollama
          ? {
              model: s.model,
              stream: false,
              think: false,
              format:
                prompt === instructions
                  ? z.toJSONSchema(compact ? altResponse : verdict)
                  : "json",
              options: { temperature: 0, num_predict: compact ? 120 : 600 },
              messages: [
                { role: "system", content: compact?.system ?? prompt },
                { role: "user", content: compact?.user ?? data, images },
              ],
            }
          : {
              model: s.model,
              temperature: 0,
              max_tokens: 600,
              ...(anthropic
                ? { system: prompt, messages: [user] }
                : {
                    response_format: { type: "json_object" },
                    messages: [{ role: "system", content: prompt }, user],
                  }),
            },
      ),
    });
    if (!result.ok) throw Error("AI HTTP " + result.status);
    const body: any = await result.json();
    if (compact) {
      const answer = altResponse.parse(JSON.parse(body.message.content));
      return JSON.stringify({
        problem: answer.problem,
        certainty: "needs-review",
        pl: "Porównaj opis modelu z tekstem alternatywnym.",
        en: "Compare the model description with the alternative text.",
        suggestion: answer.description,
      });
    }
    if (ollama) return body.message.content;
    return anthropic ? body.content[0].text : body.choices[0].message.content;
  }
}
export async function assess(
  provider: JudgeProvider,
  model: string,
  data: string,
  images: string[],
  cache = ".fokus/cache",
) {
  const key = hash(JSON.stringify([version, model, data, images]));
  const file = join(cache, key + ".json");
  try {
    return verdict.parse(JSON.parse(await readFile(file, "utf8")));
  } catch {}
  for (let i = 0; i < 2; i++) {
    try {
      const result = verdict.parse(
        JSON.parse(await provider.ask(instructions, data, images)),
      );
      await mkdir(cache, { recursive: true });
      await writeFile(file, JSON.stringify(result));
      return result;
    } catch {}
  }
  return null;
}

export async function judge(
  h: Handle,
  provider: Provider,
  base: Finding[],
  out: string,
) {
  const { page } = h;
  const settings = provider.settings;
  const findings: Finding[] = [],
    fixes: Fix[] = [];
  const items = await page.evaluate(() => {
    const context = document.querySelector("h1")?.textContent?.slice(0, 160);
    const readonly = !!document.querySelector("[data-fokus-readonly]");
    return [...document.querySelectorAll("img,a[href],button")]
      .filter(
        (e) =>
          e.getClientRects().length &&
          getComputedStyle(e).visibility === "visible",
      )
      .map((e) => {
        const sel = window.fokusSelector(e);
        const clone = e.cloneNode(true) as Element;
        clone
          .querySelectorAll("input,textarea,select,script,style")
          .forEach((n) => n.remove());
        for (const n of [clone, ...clone.querySelectorAll("*")])
          for (const a of n.getAttributeNames())
            if (!["alt", "title", "aria-label", "role"].includes(a))
              n.removeAttribute(a);
        return {
          sel,
          readonly,
          context,
          html: clone.outerHTML.slice(0, 500),
          alt: e.getAttribute("alt") ?? "",
          text: e.textContent ?? "",
          ref: e.closest("[data-fokus-src]")?.getAttribute("data-fokus-src"),
          task: e.matches("img")
            ? "alt-meaningful"
            : e.matches("a")
              ? "link-name"
              : "button-name",
        };
      });
  });
  for (const b of base.filter((f) =>
    ["kbd:focus-visible", "form:error"].includes(f.ruleId),
  )) {
    items.push({
      sel: b.selector,
      task: b.ruleId === "form:error" ? "error-clarity" : "focus-visible",
      html: redact(b.evidence.note ?? ""),
      context: undefined,
      ref: null,
      readonly: true,
      alt: "",
      text: "",
    });
  }
  for (const item of items) {
    const { sel, task } = item;
    const images: string[] = [];
    let failed = false;
    if (task === "alt-meaningful") {
      try {
        images.push(
          (await page.locator(sel).screenshot({ timeout: 2000 })).toString(
            "base64",
          ),
        );
      } catch {
        failed = true;
      }
    }
    if (task === "focus-visible") {
      const file = base.find(
        (f) => f.selector === sel && f.ruleId === "kbd:focus-visible",
      )!.evidence.screenshot!;
      for (const suffix of ["", ".before.png"])
        images.push(await readFile(join(out, file + suffix), "base64"));
    }
    const data = JSON.stringify({
      task,
      html: redact(item.html),
      context: redact(item.context ?? ""),
    });
    const result = failed
      ? null
      : await assess(
          provider,
          [settings.provider, settings.endpoint, settings.model].join("/"),
          data,
          images,
        );
    if (result && !result.problem) {
      if (task === "focus-visible") {
        const b = base.find(
          (f) => f.selector === sel && f.ruleId === "kbd:focus-visible",
        )!;
        b.certainty = "needs-review";
        b.evidence.note = "AI: " + result.pl + " / " + result.en;
      }
      continue;
    }
    const wcag =
      task === "alt-meaningful"
        ? "1.1.1"
        : task === "focus-visible"
          ? "2.4.7"
          : task === "error-clarity"
            ? "3.3.3"
            : task === "link-name"
              ? "2.4.4"
              : "4.1.2";
    const f = make(
      page.url(),
      "judge:" + task,
      sel,
      [wcag],
      result?.certainty ?? "needs-review",
      result
        ? [result.pl, result.en]
        : [
            "Brak oceny AI. Sprawdź ręcznie.",
            "AI unavailable. Review manually.",
          ],
      {
        evidence: {
          html: item.html,
          note: result
            ? "AI " +
              settings.model +
              " · " +
              version +
              " · " +
              result.suggestion
            : "AI: limit, błąd lub niepoprawna odpowiedź / budget, error or invalid response",
        },
      },
    );
    findings.push(f);
    if (!result || !item.ref || item.readonly) continue;
    f.sourceRef = item.ref;
    f.source = "content";
    let fix: Fix | undefined;
    if (task === "alt-meaningful" && /^wp:attachment:\d+$/.test(item.ref))
      fix = propose(
        f,
        "alt-text",
        "_wp_attachment_image_alt",
        item.alt,
        result.suggestion,
        "judge",
      );
    if (
      task === "link-name" &&
      /^wp:menu-item:\d+$/.test(item.ref) &&
      result.suggestion
    )
      fix = propose(
        f,
        "link-name",
        "post_title",
        item.text,
        result.suggestion,
        "judge",
      );
    if (fix) fixes.push(fix);
  }
  return { findings, fixes };
}
