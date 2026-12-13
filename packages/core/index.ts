import { createHash } from "node:crypto";
import { z } from "zod";

const str = z.string();
const positive = z.number().int().positive();
const viewport = z.object({ width: positive, height: positive });
export const modelSchema = z.strictObject({
  provider: z.enum(["openai", "anthropic", "ollama"]).default("openai"),
  endpoint: z.url(),
  model: str.min(1),
  keyEnv: str.default("FOKUS_API_KEY"),
  maxCalls: positive.default(20),
  maxCost: z.number().nonnegative().default(0),
  costPerCall: z.number().nonnegative().optional(),
  enabled: z.boolean().default(false),
});
export const configSchema = z.strictObject({
  domains: z.array(str.min(1)).min(1),
  maxPages: positive.default(20),
  concurrency: positive.max(16).default(4),
  requestsPerSecond: positive.default(10),
  maxTabs: positive.default(200),
  maxSteps: positive.default(30),
  blockedNames: z.array(str.min(1)).default([]),
  language: z.enum(["pl", "en"]).default("pl"),
  viewports: z
    .array(viewport)
    .min(1)
    .default([{ width: 1280, height: 800 }]),
  judge: modelSchema.optional(),
});
export type Config = z.infer<typeof configSchema>;
export function allowed(input: string, config: Config) {
  const u = new URL(input);
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    !config.domains.includes(u.host)
  )
    throw Error("Poza listą dozwolonych domen / Host blocked: " + u.host);
  return u.href;
}
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const rect = viewport.extend({
  width: z.number(),
  height: z.number(),
  x: z.number(),
  y: z.number(),
});
const element = z.object({
  selector: str,
  role: str,
  name: str,
  rect,
  screenshot: str.optional(),
});
export type ElementInfo = z.infer<typeof element>;
const message = z.object({ pl: str, en: str });
const finding = z
  .object({
    id: str,
    ruleId: str,
    layer: z.enum(["rules", "interact", "judge"]),
    certainty: z.enum(["confirmed", "likely", "needs-review"]),
    severity: z.enum(["critical", "serious", "moderate", "minor"]),
    wcag: z.array(str),
    en301549: z.array(str),
    url: z.url(),
    journeyStep: str.optional(),
    selector: str,
    source: z.enum(["content", "template", "plugin", "script", "unknown"]),
    sourceRef: str.optional(),
    fixability: z.enum(["auto-content", "auto-template", "manual"]),
    evidence: z.object({
      html: str.optional(),
      screenshot: str.optional(),
      /** The whole viewport, reduced, with the element marked. */
      overview: str.optional(),
      /** The marked element enlarged. */
      zoom: str.optional(),
      focusSequence: z.array(element).optional(),
      note: str.optional(),
    }),
    message,
  })
  .refine((f) => f.layer !== "judge" || f.certainty !== "confirmed");
const fix = z.object({
  findingId: str,
  kind: z.enum([
    "alt-text",
    "link-name",
    "button-name",
    "heading-level",
    "form-label",
  ]),
  target: z.object({ platform: z.literal("wordpress"), ref: str, field: str }),
  before: str,
  after: str,
  rationale: str,
  producedBy: z.enum(["rule", "judge"]),
});
export const reportSchema = z.object({
  schemaVersion: z.literal("1.0"),
  findings: z.array(finding),
  fixes: z.array(fix),
  pages: z.array(
    z.object({
      url: str,
      viewport,
      journeyStep: str.optional(),
      focusSequence: z.array(element),
    }),
  ),
  summary: z.object({
    confirmed: z.number(),
    likely: z.number(),
    "needs-review": z.number(),
    untested: z.array(str),
  }),
  warnings: z.array(str),
});
export type Report = z.infer<typeof reportSchema>;
export type Finding = z.infer<typeof finding>;
export type Fix = z.infer<typeof fix>;
export type Certainty = Finding["certainty"];
export type Layer = Finding["layer"];
export type Source = Finding["source"];
export type Fixability = Finding["fixability"];
export const wcagAA =
  "1.1.1 1.2.1 1.2.2 1.2.3 1.2.4 1.2.5 1.3.1 1.3.2 1.3.3 1.3.4 1.3.5 1.4.1 1.4.2 1.4.3 1.4.4 1.4.5 1.4.10 1.4.11 1.4.12 1.4.13 2.1.1 2.1.2 2.1.4 2.2.1 2.2.2 2.3.1 2.4.1 2.4.2 2.4.3 2.4.4 2.4.5 2.4.6 2.4.7 2.4.11 2.5.1 2.5.2 2.5.3 2.5.4 2.5.7 2.5.8 3.1.1 3.1.2 3.2.1 3.2.2 3.2.3 3.2.4 3.2.6 3.3.1 3.3.2 3.3.3 3.3.4 3.3.7 3.3.8 4.1.2 4.1.3".split(
    " ",
  );
export const enMap = (criteria: string[]) => criteria.map((id) => "9." + id);
export function make(
  url: string,
  ruleId: string,
  selector: string,
  wcag: string[],
  certainty: Certainty,
  labels: [string, string],
  extra: Partial<Finding> = {},
): Finding {
  const layer = ruleId.startsWith("judge:")
    ? "judge"
    : /^(kbd|modal|form):/.test(ruleId)
      ? "interact"
      : "rules";
  return {
    id: hash(JSON.stringify([ruleId, url, selector])),
    ruleId,
    layer,
    url,
    selector,
    wcag,
    en301549: enMap(wcag),
    source: "unknown",
    fixability: "manual",
    severity: "serious",
    certainty,
    message: { pl: labels[0], en: labels[1] },
    evidence: {},
    ...extra,
  };
}
/** Removes form values, email addresses and phone numbers before HTML leaves the scanner. */
export function redact(s: string) {
  return s
    .replace(/<(textarea|select)\b[^>]*>[\s\S]*?<\/\1>/gi, "[field]")
    .replace(/\svalue\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/gi, "[email]")
    .replace(/\+?\d[\d ().-]{6,}\d/g, "[phone]");
}
export const protectedPath = (url: string) =>
  /\/(cart|checkout|my-account|koszyk|kasa|zamowienie|moje-konto|konto|order-pay)(\/|$)/i.test(
    decodeURIComponent(new URL(url).pathname),
  );
export function propose(
  f: Finding,
  kind: Fix["kind"],
  field: string,
  before: string,
  after: string,
  producedBy: Fix["producedBy"],
): Fix | undefined {
  if (!f.sourceRef || protectedPath(f.url) || before === after) return;
  f.fixability = "auto-content";
  return {
    findingId: f.id,
    kind,
    target: { platform: "wordpress", ref: f.sourceRef, field },
    before,
    after,
    rationale: f.message.pl,
    producedBy,
  };
}
