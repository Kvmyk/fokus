import { z } from "zod";
import type { Locator, Page } from "playwright-core";
import type { Handle } from "../engine";
import { allowed, protectedPath, type Config } from "../core";
import { redact, type JudgeProvider } from "../judge";
import { discover } from "../judge/prompts";

const str = z.string().min(1);
const target = z.object({
  role: z
    .enum([
      "link",
      "button",
      "textbox",
      "checkbox",
      "combobox",
      "tab",
      "menuitem",
      "radio",
    ])
    .optional(),
  name: str.optional(),
  label: str.optional(),
  css: str.optional(),
});
const step = z.discriminatedUnion("action", [
  z.object({ action: z.literal("goto"), url: str }),
  target.extend({ action: z.literal("click") }),
  target.extend({ action: z.literal("fill"), value: z.string() }),
  z.object({
    action: z.literal("press"),
    key: z.enum([
      "Tab",
      "Shift+Tab",
      "Escape",
      "ArrowDown",
      "ArrowUp",
      "ArrowLeft",
      "ArrowRight",
      "Enter",
      "Space",
    ]),
  }),
  target.extend({ action: z.literal("waitFor") }),
  target.extend({ action: z.literal("validate") }),
  z.object({ action: z.literal("assertUrl"), url: str }),
]);
export const journey = z.array(step).min(1);
export type Step = z.infer<typeof step>;
export const woo: Step[] = [
  { action: "goto", url: "/" },
  {
    action: "click",
    css: ".product-category a, .product-categories a, a[href*='/product-category/'], a[href*='/kategoria-produktu/']",
  },
  {
    action: "click",
    css: "li.product:not(.product-category) a.woocommerce-LoopProduct-link, .wc-block-grid__product-link",
  },
  {
    action: "click",
    role: "button",
    name: "Dodaj do koszyka",
    css: "button.single_add_to_cart_button",
  },
  {
    action: "click",
    css: "a.cart-contents, .woocommerce-message a.wc-forward, a.added_to_cart",
  },
  { action: "click", css: "a.checkout-button, .wc-block-cart__submit-button" },
  {
    action: "fill",
    label: "Imię",
    css: "#billing_first_name,#billing-first_name",
    value: "Test",
  },
  {
    action: "fill",
    label: "Nazwisko",
    css: "#billing_last_name,#billing-last_name",
    value: "Fokus",
  },
  {
    action: "fill",
    label: "Adres e-mail",
    css: "#billing_email,#email",
    value: "test@example.invalid",
  },
];
const forbidden = [
  "zamawiam",
  "kupuję",
  "kupuje",
  "kup teraz",
  "płacę",
  "zapłać",
  "place order",
  "pay",
  "buy now",
  "confirm order",
  "złóż zamówienie",
  "place_order",
  "place-order",
  "order-pay",
  "complete purchase",
  "zamów i",
  "submit order",
];
const normalize = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * A blocked phrase must start a word, so "pay" stops "Pay now" and "PayPal"
 * but not "Display". Separators such as "_" and "-" count as word breaks.
 */
export function blocked(name: string, config: Config) {
  const clean = normalize(name);
  return [...forbidden, ...config.blockedNames].some((phrase) =>
    new RegExp("(?<![\\p{L}\\p{N}])" + escape(normalize(phrase)), "u").test(
      clean,
    ),
  );
}
async function locate(page: Page, t: z.infer<typeof target>) {
  const primary = t.label
    ? page.getByLabel(t.label, { exact: true })
    : t.role
      ? page.getByRole(t.role, { name: t.name, exact: true })
      : null;
  if (primary && (!t.css || (await primary.count()))) return primary.first();
  if (!t.css || />>|^\w+=/.test(t.css)) throw Error("Locator");
  return page.locator("css=" + t.css).first();
}
async function inspect(h: Handle, loc: Locator) {
  const info = await loc.evaluate((e) => {
    const a = e.closest("a");
    const form = e.closest("form");
    return {
      name: [
        e.textContent,
        e.getAttribute("aria-label"),
        e.getAttribute("title"),
        e.id,
        e.className,
        e.getAttribute("value"),
        e.getAttribute("name"),
      ].join(" "),
      href: a?.href,
      action: form?.action,
      cart: !!e.closest(
        ".single_add_to_cart_button,.add_to_cart_button,[name=add-to-cart]",
      ),
      checkout: !!e.closest(
        "form.checkout,.wc-block-checkout,form.woocommerce-checkout,#payment,.woocommerce-MyAccount-content",
      ),
      sensitive: e.matches(
        'input[type=password],input[type=file],input[type=hidden],[autocomplete^="cc-"]',
      ),
    };
  });
  if (info.href) allowed(info.href, h.config);
  if (info.action) allowed(info.action, h.config);
  if (
    blocked(
      info.name + " " + (await loc.ariaSnapshot()) + " " + (info.href ?? ""),
      h.config,
    ) ||
    info.sensitive
  )
    throw Error("Zablokowany cel / Blocked target");
  return info;
}
export async function execute(h: Handle, s: Step, base: string) {
  const { page } = h;
  if (s.action === "goto") return h.goto(new URL(s.url, base).href);
  if (s.action === "assertUrl") {
    if (page.url() !== new URL(s.url, base).href)
      throw Error("URL: " + page.url());
    return;
  }
  const loc =
    s.action === "press" ? page.locator(":focus") : await locate(page, s);
  if (s.action === "waitFor") return loc.waitFor({ state: "visible" });
  if (s.action === "press" && !["Enter", "Space"].includes(s.key))
    return h.pressKey(s.key);
  const info = await inspect(h, loc);
  if (s.action === "fill") {
    if (
      !(await loc.evaluate((e) =>
        e.matches(
          "textarea,input:not([type]),input[type=text],input[type=tel],input[type=email],input[type=search],input[type=number]",
        ),
      ))
    )
      throw Error("Pole / Field");
    await loc.fill(s.value);
    return;
  }
  if (
    info.checkout ||
    /\/(checkout|kasa|order-pay|my-account|moje-konto)(\/|$)/i.test(
      new URL(page.url()).pathname,
    )
  )
    throw Error("Tylko odczyt / Read only");
  if (s.action === "validate") {
    if (
      protectedPath(page.url()) ||
      !(await loc.evaluate(
        (e) =>
          e instanceof HTMLFormElement && !e.checkValidity() && !e.noValidate,
      ))
    )
      throw Error("Wymagany niepoprawny formularz / Invalid form required");
    await loc.evaluate((e) => (e as HTMLFormElement).requestSubmit());
    return;
  }
  h.cart = info.cart;
  try {
    if (s.action === "click") await loc.click();
    else await h.pressKey(s.key);
    await h.stable();
  } finally {
    h.cart = false;
  }
}

export async function replay(
  h: Handle,
  url: string,
  steps: Step[],
  visit: (label: string, validate: boolean) => Promise<void>,
) {
  if (steps.length > h.config.maxSteps)
    throw Error("Limit kroków / Step limit");
  if (steps[0].action !== "goto") await h.goto(url);
  for (const [i, s] of steps.entries()) {
    const label = i + 1 + " " + s.action;
    try {
      await execute(h, s, url);
      if (
        ["goto", "click", "press", "validate"].includes(s.action) ||
        i === steps.length - 1
      )
        await visit(label, s.action === "validate");
    } catch (e) {
      throw Error(
        label +
          " — krok nieudany, nagraj ponownie / step failed, record again. " +
          e,
      );
    }
  }
}

const decision = z.discriminatedUnion("action", [
  z.object({ action: z.literal("done") }),
  z.object({
    action: z.literal("click"),
    index: z.number().int().nonnegative(),
  }),
  z.object({
    action: z.literal("fill"),
    index: z.number().int().nonnegative(),
    value: str.max(150),
  }),
]);
export async function record(
  h: Handle,
  url: string,
  goal: string,
  provider: JudgeProvider,
) {
  const steps: Step[] = [{ action: "goto", url }];
  const history: string[] = [];
  const checkoutGoal =
    /checkout|kas[yęa]/i.test(goal) && /cart|koszyk/i.test(goal);
  await h.goto(url);
  while (steps.length < h.config.maxSteps) {
    if (
      checkoutGoal &&
      (await h.page.locator("form.checkout,.wc-block-checkout").count())
    )
      return steps;
    const items = await h.page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "a[href],button,[role=button],input[type=text],input[type=email],textarea",
        ),
      ]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.width > 2 &&
            r.height > 2 &&
            r.right > 0 &&
            r.left < innerWidth &&
            getComputedStyle(e).visibility === "visible" &&
            !e.matches(":disabled") &&
            !e.closest("[inert],[aria-hidden=true]")
          );
        })
        .map((e) => ({
          href: e instanceof HTMLAnchorElement ? e.href : "",
          main: !!e.closest("main,[role=main]"),
          phase: e.matches("a.checkout-button,.wc-block-cart__submit-button")
            ? 5
            : e.matches(".woocommerce-message a.wc-forward,a.added_to_cart")
              ? 4
              : e.matches(".single_add_to_cart_button")
                ? 3
                : e.matches(
                      "li.product:not(.product-category) a.woocommerce-LoopProduct-link,.wc-block-grid__product-link",
                    )
                  ? 2
                  : e.matches(".product-category a,.product-categories a")
                    ? 1
                    : 0,
          role: e.matches("a")
            ? ("link" as const)
            : e.matches("button,[role=button]")
              ? ("button" as const)
              : ("textbox" as const),
          name: (
            e.getAttribute("aria-label") ||
            e.innerText ||
            (e as HTMLInputElement).labels?.[0]?.innerText ||
            ""
          )
            .trim()
            .slice(0, 120),
          css: window.fokusSelector(e),
        })),
    );
    const available = items
      .filter((t) => {
        try {
          if (t.href) allowed(t.href, h.config);
        } catch {
          return false;
        }
        return (
          !blocked(t.name + " " + t.css + " " + t.href, h.config) &&
          !history.includes("click " + redact(t.name))
        );
      })
      .sort((a, b) => Number(b.main) - Number(a.main));
    // On known shop pages expose only actions for the next shopping stage.
    const phase = checkoutGoal
      ? Math.max(0, ...available.map((t) => t.phase))
      : 0;
    const safe = phase ? available.filter((t) => t.phase === phase) : available;
    const data = {
      goal: redact(goal),
      history,
      path: redact(new URL(h.page.url()).pathname),
      items: safe.map(({ role, name, href }, index) => ({
        index,
        role,
        name: redact(name),
        destination: href ? redact(new URL(href).pathname) : undefined,
      })),
    };
    const decide = async () =>
      decision.parse(
        JSON.parse(await provider.ask(discover, JSON.stringify(data))),
      );
    const next = await decide().catch(decide);
    if (next.action === "done") return steps;
    const t = safe[next.index];
    if (!t) throw Error("Nieznany element / Unknown control");
    const unique =
      t.name &&
      (await h.page
        .getByRole(t.role, { name: t.name, exact: true })
        .count()) === 1;
    const locator = unique
      ? { role: t.role, name: t.name, css: t.css }
      : { css: t.css };
    const s: Step =
      next.action === "click"
        ? { action: "click", ...locator }
        : {
            action: "fill",
            ...locator,
            label: unique ? t.name : undefined,
            value: next.value,
          };
    await execute(h, s, url);
    history.push(next.action + " " + redact(t.name));
    console.error("→", redact(new URL(h.page.url()).pathname));
    steps.push(s);
  }
  throw Error("Limit kroków / Step limit");
}
