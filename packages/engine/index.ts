import {
  chromium,
  type Browser,
  type CDPSession,
  type Page,
  type Route,
} from "playwright-core";
import { allowed, type Config, type ElementInfo } from "../core";
import { setTimeout as delay } from "node:timers/promises";

type Options = { viewport: { width: number; height: number }; locale?: string };
type Rect = ElementInfo["rect"];
/** Focused element. `frame` marks focus that moved into an embedded frame. */
export type Focus = ElementInfo & { frame?: boolean };
export interface BrowserDriver {
  newPage(opts: Options): Promise<PageHandle>;
  close(): Promise<void>;
}
export interface PageHandle {
  goto(url: string): Promise<void>;
  evaluate<T>(fn: string | ((arg: any) => T), arg?: any): Promise<Awaited<T>>;
  pressKey(key: string): Promise<void>;
  focusedElement(): Promise<Focus | null>;
  axTree(): Promise<{ nodes: any[] }>;
  screenshot(opts?: { clip?: Rect }): Promise<Uint8Array>;
  /** JPEG of a viewport area. A scale above 1 renders more detail, not larger pixels. */
  capture(clip: Rect, scale?: number, quality?: number): Promise<Uint8Array>;
  close(): Promise<void>;
}

declare global {
  interface Window {
    /** Stable CSS path. Parts inside open shadow roots are joined with " >>> ". */
    fokusSelector: (e: Element) => string;
    /** Resolves a path produced by fokusSelector or an axe target. */
    fokusFind: (selector: string) => Element | null;
    /** Focused element, followed into open shadow roots. */
    fokusActive: () => Element | null;
  }
}
export function selectors() {
  const path = (el: Element): string => {
    const root = el.getRootNode() as Document | ShadowRoot;
    const parts: string[] = [];
    for (let e: Element | null = el; e; e = e.parentElement) {
      if (e.id && root.querySelectorAll("#" + CSS.escape(e.id)).length === 1) {
        parts.unshift("#" + CSS.escape(e.id));
        break;
      }
      const siblings = (e.parentElement ?? (e.parentNode as ParentNode | null))
        ?.children;
      const n = siblings ? Array.from(siblings).indexOf(e) + 1 : 1;
      parts.unshift(e.localName + ":nth-child(" + n + ")");
    }
    const own = parts.join(" > ");
    return root instanceof ShadowRoot ? path(root.host) + " >>> " + own : own;
  };
  window.fokusSelector = path;
  window.fokusFind = (selector) => {
    let scope: Document | ShadowRoot | null = document;
    let found: Element | null = null;
    try {
      for (const part of selector.split(" >>> ")) {
        if (!scope) return null;
        found = scope.querySelector(part);
        if (!found) return null;
        scope = found.shadowRoot;
      }
    } catch {
      return null;
    }
    return found;
  };
  window.fokusActive = () => {
    let e = document.activeElement;
    while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement;
    return e;
  };
}

export function throttle(rate: number) {
  let next = 0;
  return async () => {
    const now = Date.now();
    const slot = Math.max(now, next);
    next = slot + 1000 / rate;
    await delay(slot - now);
  };
}

const outside = (host: string) =>
  Error(
    "Przekierowanie poza dozwolone domeny / Redirect to a host outside the allowed list: " +
      host,
  );

export class Driver implements BrowserDriver {
  private token = process.env.FOKUS_TOKEN;
  private session?: string;
  private constructor(
    readonly browser: Browser,
    readonly config: Config,
    readonly origin: string,
    readonly pause: () => Promise<void>,
  ) {}
  static async launch(
    config: Config,
    url: string,
    pause = throttle(config.requestsPerSecond),
  ) {
    const origin = new URL(allowed(url, config)).origin;
    return new Driver(
      await chromium.launch({ executablePath: process.env.FOKUS_BROWSER }),
      config,
      origin,
      pause,
    );
  }
  private async route(route: Route, h: Handle) {
    const req = route.request();
    const main =
      req.isNavigationRequest() && req.frame() === h.page.mainFrame();
    try {
      let u: URL;
      try {
        u = new URL(allowed(req.url(), this.config));
      } catch (e) {
        if (main) h.blocked = new URL(req.url()).host;
        throw e;
      }
      const data = req.postData() ?? "";
      const cart =
        h.cart &&
        (/wc-ajax=add_to_cart|[?&]add-to-cart=\d+/.test(u.search) ||
          new URLSearchParams(data).has("add-to-cart") ||
          /name="add-to-cart"\s+\d+/.test(data));
      if (
        !["GET", "HEAD"].includes(req.method()) &&
        !(req.method() === "POST" && cart)
      )
        return await route.abort();
      if (
        /wc-ajax=(checkout|payment)|\/wc\/store\/v\d+\/checkout|order-pay|place_order|[?&]pay_for_order/i.test(
          decodeURIComponent(u.href),
        )
      )
        return await route.abort();
      await this.pause();
      const headers = { ...req.headers() };
      delete headers["x-fokus-token"];
      delete headers["x-fokus-session"];
      if (this.session && u.origin === this.origin && req.isNavigationRequest())
        headers["x-fokus-session"] = this.session;
      if (this.token && main && u.origin === this.origin) {
        headers["x-fokus-token"] = this.token;
        this.token = undefined;
      }
      // Check each redirect as a separate request. Never forward a token across redirects.
      const response = await route.fetch({
        headers,
        maxRedirects: 0,
        timeout: 15000,
      });
      try {
        const clean = { ...response.headers() };
        if (
          response.status() >= 300 &&
          response.status() < 400 &&
          clean.location
        ) {
          const target = new URL(clean.location, u);
          try {
            allowed(target.href, this.config);
          } catch (e) {
            if (main) h.blocked = target.host;
            throw e;
          }
        }
        if (headers["x-fokus-token"] && clean["x-fokus-session"])
          this.session = clean["x-fokus-session"];
        delete clean["x-fokus-session"];
        await route.fulfill({ response, headers: clean });
      } finally {
        await response.dispose();
      }
    } catch {
      await route.abort().catch(() => {});
    }
  }
  async newPage(opts: Options) {
    const context = await this.browser.newContext({
      ...opts,
      locale: opts.locale ?? "pl-PL",
      reducedMotion: "reduce",
      serviceWorkers: "block",
      bypassCSP: true,
      acceptDownloads: false,
    });
    await context.addInitScript(selectors);
    await context.routeWebSocket("**/*", (ws) => ws.close());
    const page = await context.newPage();
    context.on("page", (other) => {
      if (other !== page) void other.close();
    });
    page.setDefaultTimeout(4000);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Accessibility.enable");
    const handle = new Handle(page, cdp, this.config);
    await context.route("**/*", (r) => this.route(r, handle));
    return handle;
  }
  close() {
    return this.browser.close();
  }
}

export class Handle implements PageHandle {
  cart = false;
  /** Host of the last main-frame navigation stopped by the domain list. */
  blocked?: string;
  constructor(
    readonly page: Page,
    readonly cdp: CDPSession,
    readonly config: Config,
  ) {}
  async stable() {
    await this.page.waitForLoadState("domcontentloaded");
    await this.page
      .waitForLoadState("networkidle", { timeout: 3000 })
      .catch(() => {});
    try {
      allowed(this.page.url(), this.config);
    } catch (e) {
      if (this.blocked) throw outside(this.blocked);
      throw e;
    }
    await this.page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((resolve) => {
        let timer: number;
        const finish = () => {
          observer.disconnect();
          clearTimeout(timer);
          resolve();
        };
        const reset = () => {
          clearTimeout(timer);
          timer = window.setTimeout(finish, 100);
        };
        const observer = new MutationObserver(reset);
        observer.observe(document, {
          subtree: true,
          childList: true,
          attributes: true,
        });
        reset();
        setTimeout(finish, 1000);
      });
    });
  }
  async goto(url: string) {
    this.blocked = undefined;
    let response;
    try {
      response = await this.page.goto(allowed(url, this.config), {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
    } catch (e) {
      if (this.blocked) throw outside(this.blocked);
      throw e;
    }
    if (response && !response.ok())
      throw Error("HTTP " + response.status() + " " + url);
    await this.stable();
  }
  evaluate<T>(fn: string | ((arg: any) => T), arg?: any) {
    return this.page.evaluate(fn, arg) as Promise<Awaited<T>>;
  }
  pressKey(key: string) {
    return this.page.keyboard.press(key);
  }
  axTree() {
    return this.cdp.send("Accessibility.getFullAXTree");
  }
  async focusedElement(): Promise<Focus | null> {
    const info = await this.page.evaluate(() => {
      const e = window.fokusActive();
      if (!e || e === document.body || e === document.documentElement)
        return null;
      const { x, y, width, height } = e.getBoundingClientRect();
      return {
        selector: window.fokusSelector(e),
        rect: { x, y, width, height },
        role: e.getAttribute("role") ?? e.localName,
        name: e.getAttribute("aria-label") ?? "",
        frame: /^(iframe|frame|object|embed)$/.test(e.localName),
      };
    });
    if (!info) return null;
    const { result } = await this.cdp.send("Runtime.evaluate", {
      expression: "window.fokusActive()",
    });
    if (result.objectId) {
      try {
        const { nodes } = await this.cdp.send(
          "Accessibility.getPartialAXTree",
          { objectId: result.objectId, fetchRelatives: false },
        );
        info.role = nodes[0]?.role?.value ?? info.role;
        info.name = nodes[0]?.name?.value ?? info.name;
      } finally {
        await this.cdp.send("Runtime.releaseObject", {
          objectId: result.objectId,
        });
      }
    }
    return info;
  }
  screenshot(opts?: { clip?: Rect }) {
    return this.page.screenshot({
      ...opts,
      animations: "disabled",
      caret: "hide",
    });
  }
  async capture(clip: Rect, scale = 1, quality = 80) {
    // The protocol takes document coordinates.
    const scroll = await this.page.evaluate(() => [scrollX, scrollY]);
    const { data } = await this.cdp.send("Page.captureScreenshot", {
      format: "jpeg",
      quality,
      clip: { ...clip, x: clip.x + scroll[0], y: clip.y + scroll[1], scale },
    });
    return Buffer.from(data, "base64");
  }
  close() {
    return this.page.context().close();
  }
}
export { mark, markLimit } from "./marks";
