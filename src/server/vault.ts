// Where secrets are kept: one sealed file in ~/.patchbay, and the key to it in this machine's own keychain. Where there is no
// keychain the key is a file only its owner can read, and whoever asks is told so. Nothing here prints, logs or throws a value.
import { execFile } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HOME } from "../blueprint/shelf.ts";

/** Holds one short value under a name. */
export interface Keychain { name: string; get(): Promise<string | undefined>; set(value: string): Promise<void> }

/** Runs a program with what it needs on its standard input, so that a secret is never in the list of running programs. */
const run = (file: string, args: string[], input?: string): Promise<{ ok: boolean; out: string }> => new Promise((done) => {
  const child = execFile(file, args, { windowsHide: true, timeout: 60_000 }, (e, out) => done({ ok: !e, out: String(out) }));
  child.stdin?.on("error", () => {});
  child.stdin?.end(input ?? "");
});
const SERVICE = "patchbay", ACCOUNT = "sealing key";
export const mac = (keychain?: string): Keychain => ({
  name: "the macOS keychain",
  get: async () => { const r = await run("/usr/bin/security", ["find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w", ...(keychain ? [keychain] : [])]); return r.ok ? r.out.trim() || undefined : undefined; },
  set: async (value) => { const r = await run("/usr/bin/security", ["-i"], `add-generic-password -U -s "${SERVICE}" -a "${ACCOUNT}" -w "${value}"${keychain ? ` "${keychain}"` : ""}\n`); if (!r.ok) throw new Error("The macOS keychain would not keep the key"); },
});
const linux = (): Keychain => ({
  name: "this machine's keyring",
  get: async () => { const r = await run("secret-tool", ["lookup", "service", SERVICE, "account", ACCOUNT]); return r.ok ? r.out.trim() || undefined : undefined; },
  set: async (value) => { const r = await run("secret-tool", ["store", "--label", "Patchbay", "service", SERVICE, "account", ACCOUNT], value); if (!r.ok) throw new Error("The keyring would not keep the key"); },
});
/** Windows seals the key for this user, and the sealed key lies beside the file. */
const windows = (home: string): Keychain => {
  const at = join(home, "key.dpapi"), ps = (script: string, input: string) => run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Add-Type -AssemblyName System.Security; $v=[Console]::In.ReadToEnd().Trim(); ${script}`], input);
  return {
    name: "Windows, for your user only",
    get: async () => { if (!existsSync(at)) return undefined; const r = await ps("[Console]::Out.Write([Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($v),$null,'CurrentUser')))", readFileSync(at, "utf8")); return r.ok ? r.out : undefined; },
    set: async (value) => { const r = await ps("[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($v),$null,'CurrentUser')))", value); if (!r.ok || !r.out) throw new Error("Windows would not seal the key"); writeFileSync(at, r.out, { mode: 0o600 }); },
  };
};
export const plainFile = (home: string): Keychain => {
  const at = join(home, "key");
  return { name: `a file only you can read (${at}), because this machine has no keychain here`, get: async () => (existsSync(at) ? readFileSync(at, "utf8").trim() || undefined : undefined), set: async (value) => { writeFileSync(at, value, { mode: 0o600 }); } };
};
export async function keychain(home: string): Promise<Keychain> {
  if (process.platform === "darwin") return mac();
  if (process.platform === "win32") return windows(home);
  return process.platform === "linux" && process.env.DBUS_SESSION_BUS_ADDRESS && (await run("secret-tool", ["--version"])).ok ? linux() : plainFile(home);
}

interface Item { value: string; at: string }
export class Vault {
  readonly home: string;
  #at: string; #by: Promise<Keychain> | Keychain | undefined; #key: Promise<Buffer | undefined> | undefined;
  #seen: { stamp: string; items: Record<string, Item> } | undefined; #turn: Promise<unknown> = Promise.resolve();
  constructor(home = HOME, by?: Keychain) { this.home = home; this.#at = join(home, "secrets"); this.#by = by; }
  async #chain(): Promise<Keychain> { return (this.#by ??= keychain(this.home)); }
  /** In words, for the person. */
  async where(): Promise<string> { return `sealed in ${this.#at}, with its key in ${(await this.#chain()).name}`; }

  /** The key, made the first time something is kept. */
  async #open(make: boolean): Promise<Buffer | undefined> {
    const had = await (this.#key ??= this.#chain().then(async (c) => { const v = await c.get(); return v ? Buffer.from(v, "base64") : undefined; }));
    if (had || !make) return had;
    // A sealed file with no key can never be opened again. It is put aside, not written over.
    if (existsSync(this.#at)) renameSync(this.#at, `${this.#at}.${Date.now()}.lost`);
    const key = randomBytes(32);
    await (await this.#chain()).set(key.toString("base64"));
    this.#key = Promise.resolve(key);
    return key;
  }
  async #all(make = false): Promise<Record<string, Item>> {
    if (!existsSync(this.#at)) { if (make) await this.#open(true); return {}; }
    const s = statSync(this.#at), stamp = `${s.mtimeMs} ${s.size} ${s.ino}`;
    if (this.#seen?.stamp === stamp) return this.#seen.items;
    const key = await this.#open(make);
    if (!key || !existsSync(this.#at)) return {};
    const b = readFileSync(this.#at);
    try {
      const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
      const items = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as Record<string, Item>;
      this.#seen = { stamp, items };
      return items;
    } catch { throw new Error(`What is kept in ${this.#at} cannot be opened with the key in ${(await this.#chain()).name}. Remove that file and sign in again.`); }
  }
  /** One change at a time, in this process and between processes. */
  #change(f: (items: Record<string, Item>) => void): Promise<void> {
    const next = this.#turn.then(async () => {
      mkdirSync(this.home, { recursive: true, mode: 0o700 });
      const lock = `${this.#at}.lock`;
      for (let i = 0; ; i++) {
        try { closeSync(openSync(lock, "wx", 0o600)); break; } catch { /* Somebody else is writing. */ }
        if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 10_000) rmSync(lock, { force: true });
        if (i > 400) throw new Error("Something else is writing to the secrets. Try again.");
        await new Promise((d) => setTimeout(d, 25));
      }
      try {
        const items = { ...(await this.#all(true)) }; f(items);
        const key = (await this.#open(true))!, iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv), body = Buffer.concat([c.update(JSON.stringify(items), "utf8"), c.final()]), half = `${this.#at}.${process.pid}.part`;
        writeFileSync(half, Buffer.concat([iv, c.getAuthTag(), body]), { mode: 0o600 });
        renameSync(half, this.#at); this.#seen = undefined;
      } finally { rmSync(lock, { force: true }); }
    });
    this.#turn = next.catch(() => {});
    return next;
  }
  async get(name: string): Promise<string | undefined> { return (await this.#all())[name]?.value; }
  set(name: string, value: string): Promise<void> { return this.#change((x) => { x[name] = { value, at: new Date().toISOString() }; }); }
  delete(name: string): Promise<void> { return this.#change((x) => { delete x[name]; }); }
  /** Names and when they were kept. Never what they are. */
  async names(under = ""): Promise<{ name: string; at: string }[]> { return Object.entries(await this.#all()).filter(([n]) => n.startsWith(under)).map(([name, x]) => ({ name, at: x.at })); }
  /** Every value, for whatever must keep them out of a log. */
  async values(): Promise<string[]> { return Object.values(await this.#all()).flatMap((x) => secretsOf(x.value)); }
}
/** A value may be one secret or several as JSON. */
function secretsOf(value: string): string[] {
  try { const v = JSON.parse(value) as unknown; if (typeof v === "object" && v) return Object.entries(v).flatMap(([k, x]) => (typeof x === "string" && x.length > 5 && !/^(at|until|as|account|scope|base|way|auth|client_id|issuer|token_endpoint)$/i.test(k) ? [x] : typeof x === "object" && x ? secretsOf(JSON.stringify(x)) : [])); } catch { /* One value. */ }
  return [value];
}
