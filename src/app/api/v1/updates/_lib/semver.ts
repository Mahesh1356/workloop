/** Tiny semver helpers (no prerelease ordering beyond "release > prerelease"). */
export type SemVer = { major: number; minor: number; patch: number; pre: string | null };

export function parseVersion(v: string | null | undefined): SemVer | null {
  if (!v) return null;
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ?? null };
}

/** -1 if a < b, 0 if equal, 1 if a > b. Unparseable versions sort lowest. */
export function compareVersions(a: string | null | undefined, b: string | null | undefined): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x && !y) return 0;
  if (!x) return -1;
  if (!y) return 1;
  for (const k of ["major", "minor", "patch"] as const) {
    if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

export function normalizeVersion(v: string): string {
  return v.trim().replace(/^v/, "");
}

/** A release counts as a security release when its name, notes or tag says so. */
export function isSecurityRelease(name: string | null | undefined, body: string | null | undefined): boolean {
  const text = `${name ?? ""}\n${body ?? ""}`;
  return /\[security\]|security (fix|release|update)|^#+\s*security/im.test(text);
}
