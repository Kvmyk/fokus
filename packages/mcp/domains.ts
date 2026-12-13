import { z } from "zod";
import { configSchema, type Config } from "../core";
import type { Language } from "../report/guidance";
import { hosts } from "../desktop/address";

/** The scan configuration without the requirement of at least one domain. */
export const mcpConfigSchema = configSchema.extend({
  domains: z.array(z.string().min(1)).default([]),
});

/** A question to the person through the harness (MCP elicitation). */
export type Asker = { canAsk: boolean; ask(message: string): Promise<boolean> };

/** A host or journey a person has not allowed. The message is meant for that person. */
export class DomainError extends Error {}

const text = {
  pl: {
    askHost: (host: string, root: string) =>
      `Fokus chce otworzyć ${host} w lokalnej przeglądarce i zapisać zrzuty ekranu w ${root}. Zezwolić w tej sesji?`,
    journey: (host: string) =>
      `Ścieżka WooCommerce w ${host} doda produkt do koszyka i wpisze dane testowe w polach zamówienia. Zamówienie nie zostanie złożone. Uruchomić?`,
  },
  en: {
    askHost: (host: string, root: string) =>
      `Fokus wants to open ${host} in a local browser and save screenshots in ${root}. Allow for this session?`,
    journey: (host: string) =>
      `The WooCommerce journey on ${host} adds a product to the cart and types test data into the checkout fields. No order is placed. Run it?`,
  },
};

/** Lowercase, punycode host as URL.host gives it, so it matches what allowed() checks. */
function normal(domain: string) {
  try {
    return new URL("http://" + domain).host || domain;
  } catch {
    return domain;
  }
}

/** Hosts the server may open: the configuration and what a person allowed in this session. */
export class Domains {
  private listed: string[];
  private approved = new Set<string>();
  constructor(
    private config: Config,
    private lang: Language,
    private configPath?: string,
  ) {
    this.listed = config.domains.map(normal);
  }

  hostOf(input: string) {
    let u: URL;
    try {
      u = new URL(input);
    } catch {
      throw new DomainError(
        "Niepoprawny adres / Invalid address: " + input.slice(0, 200),
      );
    }
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
      throw new DomainError(
        "Fokus otwiera tylko adresy http i https bez danych logowania / Fokus opens only http and https addresses without credentials.",
      );
    return u.host;
  }

  allowedHosts() {
    return [...new Set([...this.listed, ...this.approved])];
  }

  private where() {
    return {
      pl: this.configPath ?? "pliku podanym w --config",
      en: this.configPath ?? "the file passed with --config",
    };
  }

  async ensure(url: string, asker: Asker, reportsRoot: string) {
    const host = this.hostOf(url);
    if (this.allowedHosts().includes(host)) return;
    if (
      asker.canAsk &&
      (await asker.ask(text[this.lang].askHost(host, reportsRoot)))
    ) {
      for (const h of hosts(new URL(url))) this.approved.add(h);
      return;
    }
    const where = this.where();
    throw new DomainError(
      `Host ${host} nie jest na liście dozwolonych. Człowiek musi go zatwierdzić: dopisać do „domains” w ${where.pl} i uruchomić serwer ponownie albo dodać sklep w panelu Fokus (Asystenci AI). / Host ${host} is not on the allowed list. A person has to allow it: add it to "domains" in ${where.en} and restart the server, or add the shop in the Fokus panel (AI assistants).`,
    );
  }

  /** The WooCommerce journey changes the shop's cart, so it needs its own confirmation. */
  async confirmJourney(url: string, asker: Asker) {
    const host = this.hostOf(url);
    if (asker.canAsk) {
      if (await asker.ask(text[this.lang].journey(host))) return;
      throw new DomainError(
        "Ścieżka WooCommerce nie została uruchomiona, bo nie było zgody / The WooCommerce journey was not started without consent.",
      );
    }
    if (this.listed.includes(host)) return;
    const where = this.where();
    throw new DomainError(
      `Bez okna z pytaniem ścieżka WooCommerce działa tylko na hostach z „domains” w ${where.pl}. Host ${host} tam nie jest. / Without a confirmation prompt the WooCommerce journey runs only on hosts listed in "domains" in ${where.en}. Host ${host} is not listed.`,
    );
  }

  configFor(viewports?: Config["viewports"]): Config {
    return {
      ...this.config,
      domains: this.allowedHosts(),
      judge: undefined,
      ...(viewports ? { viewports } : {}),
    };
  }
}
