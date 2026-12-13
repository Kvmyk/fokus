import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";

type Skipped = { skipped: string };
export type JsonRead =
  | { ok: true; value: Record<string, unknown>; existed: boolean }
  | { ok: false; reason: string };

const unreadable =
  "pliku nie da się odczytać jako JSON, np. przez komentarze / the file is not plain JSON, e.g. it has comments";

/** A settings object. A missing or empty file is an empty object; a byte order mark is ignored. */
export function readJsonObject(path: string): JsonRead {
  if (!existsSync(path)) return { ok: true, value: {}, existed: false };
  const text = readFileSync(path, "utf8").replace(/^﻿/, "");
  if (!text.trim()) return { ok: true, value: {}, existed: true };
  try {
    const value = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value))
      return { ok: true, value, existed: true };
  } catch {}
  return { ok: false, reason: unreadable };
}

/** Writes through a temporary file in the same folder, so a crash never leaves half a file. */
export function writeAtomic(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.fokus-tmp-${randomBytes(4).toString("hex")}`;
  writeFileSync(temporary, text);
  renameSync(temporary, path);
}

/** One copy of the file as it was before Fokus first changed it. */
export function backupOnce(path: string) {
  const copy = path + ".fokus-kopia";
  if (existsSync(path) && !existsSync(copy)) copyFileSync(path, copy);
}

const section = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

/** Sets settings[key][name], keeping everything else in the file. */
export function setEntry(
  path: string,
  key: string,
  name: string,
  value: unknown,
): { status: "connected" | "updated" } | Skipped {
  const read = readJsonObject(path);
  if (!read.ok) return { skipped: read.reason };
  const current = read.value[key] === undefined ? {} : section(read.value[key]);
  if (!current)
    return {
      skipped: `„${key}” nie jest obiektem / "${key}" is not an object`,
    };
  backupOnce(path);
  writeAtomic(
    path,
    JSON.stringify(
      { ...read.value, [key]: { ...current, [name]: value } },
      null,
      2,
    ) + "\n",
  );
  return { status: name in current ? "updated" : "connected" };
}

export function removeEntry(
  path: string,
  key: string,
  name: string,
): { status: "removed" | "absent" } | Skipped {
  if (!existsSync(path)) return { status: "absent" };
  const read = readJsonObject(path);
  if (!read.ok) return { skipped: read.reason };
  const current = section(read.value[key]);
  if (!current || !(name in current)) return { status: "absent" };
  const { [name]: _, ...rest } = current;
  writeAtomic(
    path,
    JSON.stringify({ ...read.value, [key]: rest }, null, 2) + "\n",
  );
  return { status: "removed" };
}

/** A TOML string: a literal string unless the value contains an apostrophe. */
export const tomlString = (s: string) =>
  s.includes("'") ? JSON.stringify(s) : `'${s}'`;
const header = (name: string) =>
  new RegExp(`^\\s*\\[mcp_servers\\.${name}(\\.[^\\]]*)?\\]\\s*$`);

export const tomlBlock = (
  name: string,
  command: string,
  args: string[],
  eol = "\n",
) =>
  `[mcp_servers.${name}]${eol}command = ${tomlString(command)}${eol}args = [${args.map(tomlString).join(", ")}]${eol}`;

/** Appends the server table to config.toml unless a table with that name exists. */
export function tomlAppend(
  path: string,
  name: string,
  command: string,
  args: string[],
): "connected" | "exists" {
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  if (text.split(/\r?\n/).some((line) => header(name).test(line)))
    return "exists";
  backupOnce(path);
  const gap = text === "" ? "" : text.endsWith("\n") ? eol : eol + eol;
  writeAtomic(path, text + gap + tomlBlock(name, command, args, eol));
  return "connected";
}

/** Removes the server table and its subtables, up to the next unrelated table. */
export function tomlRemove(path: string, name: string): "removed" | "absent" {
  if (!existsSync(path)) return "absent";
  const text = readFileSync(path, "utf8");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const kept: string[] = [];
  let inside = false;
  let found = false;
  for (const line of text.split(/\r?\n/)) {
    if (header(name).test(line)) {
      inside = found = true;
      continue;
    }
    if (inside && /^\s*\[/.test(line)) inside = false;
    if (!inside) kept.push(line);
  }
  if (!found) return "absent";
  const result = kept.join(eol).replace(/(\r?\n)+$/, "");
  writeAtomic(path, result ? result + eol : "");
  return "removed";
}
