// Collects the open source licenses of everything shipped in the app: the
// Rust crates linked into the executable and the npm packages bundled into
// the frontend. Used by the Vite plugin below, which serves the list as the
// lazily loaded module "virtual:third-party-licenses".

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";

export interface ThirdPartyPackage {
  name: string;
  version: string;
  /** SPDX expression, or "" when the package does not declare one. */
  license: string;
  url?: string;
  /** Indexes into ThirdPartyLicenses.texts. */
  texts: number[];
}

export interface ThirdPartyLicenses {
  rust: ThirdPartyPackage[];
  npm: ThirdPartyPackage[];
  /** License texts, shared between packages that ship identical files. */
  texts: string[];
  /** Set when the Rust list could not be produced (for example without cargo). */
  rustError?: string;
}

const LICENSE_FILE = /^(licen[cs]e|copying|notice|copyright|unlicense)([-._].*)?$/i;

class TextTable {
  texts: string[] = [];
  private index = new Map<string, number>();
  add(text: string): number {
    const t = text.replace(/\r\n/g, "\n").trim();
    let i = this.index.get(t);
    if (i === undefined) {
      i = this.texts.length;
      this.texts.push(t);
      this.index.set(t, i);
    }
    return i;
  }
}

function licenseTexts(dir: string, table: TextTable, extra?: string): number[] {
  const files = new Set<string>();
  try {
    for (const f of readdirSync(dir)) {
      if (LICENSE_FILE.test(f) && statSync(join(dir, f)).isFile()) files.add(join(dir, f));
    }
  } catch {
    return [];
  }
  if (extra && existsSync(extra)) files.add(extra);
  return [...files].sort().map((f) => table.add(readFileSync(f, "utf8")));
}

function repoUrl(repo: unknown): string | undefined {
  const r = typeof repo === "string" ? repo : (repo as { url?: string } | undefined)?.url;
  if (!r) return undefined;
  const url = r
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/^ssh:\/\/git@/, "https://")
    .replace(/^github:/, "https://github.com/")
    .replace(/\.git$/, "");
  if (/^https:\/\//.test(url)) return url;
  if (/^[\w.-]+\/[\w.-]+$/.test(url)) return `https://github.com/${url}`;
  return undefined;
}

interface CargoPackage {
  id: string;
  name: string;
  version: string;
  license: string | null;
  license_file: string | null;
  manifest_path: string;
  repository: string | null;
  homepage: string | null;
}
interface CargoNode {
  id: string;
  deps: { pkg: string; dep_kinds: { kind: string | null }[] }[];
}

/** Crates linked into the app: normal (not build or dev) dependencies, for the target being built. */
function rustPackages(root: string, table: TextTable): ThirdPartyPackage[] {
  const manifest = join(root, "src-tauri", "Cargo.toml");
  const target =
    process.env.TAURI_ENV_TARGET_TRIPLE ||
    /host: (\S+)/.exec(execFileSync("rustc", ["-vV"], { encoding: "utf8" }))?.[1];
  const args = ["metadata", "--format-version", "1", "--manifest-path", manifest];
  if (target) args.push("--filter-platform", target);
  const meta = JSON.parse(execFileSync("cargo", args, { encoding: "utf8", maxBuffer: 256 << 20 })) as {
    packages: CargoPackage[];
    resolve: { root: string; nodes: CargoNode[] };
  };
  const pkgs = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>([meta.resolve.root]);
  const queue = [meta.resolve.root];
  while (queue.length) {
    for (const d of nodes.get(queue.pop()!)?.deps ?? []) {
      if (!seen.has(d.pkg) && d.dep_kinds.some((k) => k.kind === null)) {
        seen.add(d.pkg);
        queue.push(d.pkg);
      }
    }
  }
  seen.delete(meta.resolve.root);
  return [...seen]
    .map((id) => pkgs.get(id)!)
    .map((p) => {
      const dir = dirname(p.manifest_path);
      return {
        name: p.name,
        version: p.version,
        license: p.license ?? "",
        url: repoUrl(p.repository ?? undefined) ?? (p.homepage || undefined) ?? `https://crates.io/crates/${p.name}`,
        texts: licenseTexts(dir, table, p.license_file ? join(dir, p.license_file) : undefined),
      };
    });
}

/** npm packages reachable from package.json "dependencies" (devDependencies are not bundled). */
function npmPackages(root: string, table: TextTable): ThirdPartyPackage[] {
  const pkgJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")) as {
    packages: Record<string, { version?: string; license?: string; dependencies?: Record<string, string>; optionalDependencies?: Record<string, string>; peerDependencies?: Record<string, string> }>;
  };
  // Node's resolution: look in <from>/node_modules, then each parent's.
  const resolve = (from: string, name: string): string | undefined => {
    let base = from;
    for (;;) {
      const p = `${base ? `${base}/` : ""}node_modules/${name}`;
      if (lock.packages[p]) return p;
      if (!base) return undefined;
      const i = base.lastIndexOf("/node_modules/");
      base = i < 0 ? "" : base.slice(0, i);
    }
  };
  const seen = new Set<string>();
  const queue: [string, string][] = Object.keys(pkgJson.dependencies ?? {}).map((n) => ["", n]);
  while (queue.length) {
    const [from, name] = queue.pop()!;
    const p = resolve(from, name);
    if (!p || seen.has(p)) continue;
    seen.add(p);
    const e = lock.packages[p];
    for (const deps of [e.dependencies, e.optionalDependencies, e.peerDependencies]) {
      for (const n of Object.keys(deps ?? {})) queue.push([p, n]);
    }
  }
  return [...seen]
    .filter((p) => existsSync(join(root, p, "package.json"))) // skips optional packages for other platforms
    .map((p) => {
      const dir = join(root, p);
      const pj = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      const license = lock.packages[p].license ?? (typeof pj.license === "string" ? pj.license : "");
      return {
        name: pj.name ?? p.replace(/^.*node_modules\//, ""),
        version: pj.version ?? lock.packages[p].version ?? "",
        license,
        url: repoUrl(pj.repository) ?? `https://www.npmjs.com/package/${pj.name}`,
        texts: licenseTexts(dir, table),
      };
    });
}

/** For packages that declare no license: recognise the common license files by their heading. */
function inferLicense(p: ThirdPartyPackage, table: TextTable): ThirdPartyPackage {
  if (p.license) return p;
  const found = new Set<string>();
  for (const i of p.texts) {
    const head = table.texts[i].slice(0, 200);
    if (/^(the )?mit license/i.test(head)) found.add("MIT");
    else if (/^\s*apache license\s+version 2\.0/i.test(head)) found.add("Apache-2.0");
    else if (/^isc license/i.test(head)) found.add("ISC");
  }
  return found.size ? { ...p, license: `${[...found].join(" AND ")} (from license file)` } : p;
}

/** One entry per name and version (npm can install the same version in several places). */
function unique(pkgs: ThirdPartyPackage[]): ThirdPartyPackage[] {
  const m = new Map<string, ThirdPartyPackage>();
  for (const p of pkgs) {
    const k = `${p.name}@${p.version}`;
    const prev = m.get(k);
    m.set(k, prev ? { ...prev, texts: [...new Set([...prev.texts, ...p.texts])] } : p);
  }
  return [...m.values()];
}

export function collectLicenses(root: string): ThirdPartyLicenses {
  const table = new TextTable();
  const byName = (a: ThirdPartyPackage, b: ThirdPartyPackage) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version);
  let rust: ThirdPartyPackage[] = [];
  let rustError: string | undefined;
  try {
    rust = unique(rustPackages(root, table)).map((p) => inferLicense(p, table)).sort(byName);
  } catch (e) {
    rustError = String(e instanceof Error ? e.message : e).split("\n")[0];
  }
  const npm = unique(npmPackages(root, table)).map((p) => inferLicense(p, table)).sort(byName);
  return { rust, npm, texts: table.texts, rustError };
}

/** Serves collectLicenses() as "virtual:third-party-licenses". */
export function thirdPartyLicenses(root: string): Plugin {
  const id = "virtual:third-party-licenses";
  const resolved = `\0${id}`;
  return {
    name: "third-party-licenses",
    resolveId: (source) => (source === id ? resolved : undefined),
    load(source) {
      if (source !== resolved) return undefined;
      const data = collectLicenses(root);
      if (data.rustError) this.warn(`Rust license list unavailable: ${data.rustError}`);
      return `export default ${JSON.stringify(data)};`;
    },
  };
}
