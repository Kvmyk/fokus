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

/**
 * Hosts scanned for one address. Shops often redirect between the bare domain
 * and its www variant, so both are allowed. Other redirects stay blocked.
 */
export function hosts(u: URL) {
  const name = u.hostname;
  if (/^(localhost|\[::1\]|\d+\.\d+\.\d+\.\d+)$/.test(name)) return [u.host];
  const sibling = name.startsWith("www.") ? name.slice(4) : "www." + name;
  if (!sibling.includes(".")) return [u.host];
  return [u.host, sibling + (u.port ? ":" + u.port : "")];
}
