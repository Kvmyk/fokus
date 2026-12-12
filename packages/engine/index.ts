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
export interface BrowserDriver {
  newPage(opts: Options): Promise<PageHandle>;
  close(): Promise<void>;
}
export interface PageHandle {
  goto(url: string): Promise<void>;
  evaluate<T>(fn: string | ((arg: any) => T), arg?: any): Promise<Awaited<T>>;
  pressKey(key: string): Promise<void>;
  focusedElement(): Promise<ElementInfo | null>;
  axTree(): Promise<{ nodes: any[] }>;
  screenshot(opts?: { clip?: Rect }): Promise<Uint8Array>;
  close(): Promise<void>;
}

declare global {
  interface Window {
    fokusSelector: (e: Element) => string;
  }
}
export function selectors() {
  window.fokusSelector = (el) => {
    const parts: string[] = [];
    for (let e: Element | null = el; e; e = e.parentElement) {
      if (
        e.id &&
        document.querySelectorAll("#" + CSS.escape(e.id)).length === 1
      ) {
        parts.unshift("#" + CSS.escape(e.id));
        break;
      }
      const n = e.parentElement
        ? Array.from(e.parentElement.children).indexOf(e) + 1
        : 1;
      parts.unshift(e.localName + ":nth-child(" + n + ")");
    }
    return parts.join(" > ");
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
    try {
      const u = new URL(allowed(req.url(), this.config));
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
      if (
        this.token &&
        req.isNavigationRequest() &&
        u.origin === this.origin &&
        req.frame() === h.page.mainFrame()
      ) {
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
        )
          allowed(new URL(clean.location, u).href, this.config);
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
    allowed(this.page.url(), this.config);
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
    const response = await this.page.goto(allowed(url, this.config), {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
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
  async focusedElement(): Promise<ElementInfo | null> {
    const info = await this.page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body || e === document.documentElement)
        return null;
      const { x, y, width, height } = e.getBoundingClientRect();
      return {
        selector: window.fokusSelector(e),
        rect: { x, y, width, height },
        role: e.getAttribute("role") ?? e.localName,
        name: e.getAttribute("aria-label") ?? "",
      };
    });
    if (!info) return null;
    const { result } = await this.cdp.send("Runtime.evaluate", {
      expression: "document.activeElement",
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
  close() {
    return this.page.context().close();
  }
}
