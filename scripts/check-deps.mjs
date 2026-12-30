// Dependency guard (WL-78): fail when code imports a package that package.json does
// not declare (phantom dependency — breaks when the transitive copy moves), or when
// a declared dependency is never imported (dead weight in every install).
// No extra tooling: a plain scan of import/export/require/dynamic-import specifiers.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const declared = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);

// Declared on purpose without a direct import in scanned sources.
const ALLOW_UNUSED = new Map([
  // Type packages are consumed by tsc, not imported.
  ...Object.keys(pkg.devDependencies ?? {})
    .filter((d) => d.startsWith("@types/"))
    .map((d) => [d, "types for tsc"]),
  ["typescript", "tsc CLI / typecheck"],
  ["tsx", "runs scripts/*.ts via npm scripts"],
  ["supabase", "Supabase CLI via npx / npm scripts"],
  ["eslint", "lint CLI"],
  ["@vitest/coverage-v8", "loaded by vitest --coverage (WL-87)"],
  ["happy-dom", "vitest environment via @vitest-environment comments"],
  ["prettier", "format CLI (WL-80)"],
]);

const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "coverage", "out", "build"]);
const EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css"]);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (EXTS.has(path.extname(name))) files.push(p);
  }
})(root);

const specRe = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|@import\s+)["']([^"']+)["']/g;
const used = new Map(); // package -> first file
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(specRe)) {
    const spec = m[1];
    // Only specifiers that can be a package name (filters "from \"…\"" inside UI strings).
    if (!/^(@[a-z0-9][\w.-]*\/)?[a-z][\w.-]*(\/[\w./-]+)?$/.test(spec) && !spec.startsWith(".") && !spec.startsWith("@/")) continue;
    if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("@/") || spec.startsWith("node:")) continue;
    const parts = spec.split("/");
    const name = spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
    if (!used.has(name)) used.set(name, path.relative(root, file));
  }
}
// Packages named as plain strings in config (e.g. turbopack loaders in next.config.ts) count as used.
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const name of declared) if (!used.has(name) && (text.includes(`"${name}"`) || text.includes(`"${name}/`))) used.set(name, path.relative(root, file));
}
// Packages named in npm scripts (CLI entry points) count as used.
for (const cmd of Object.values(pkg.scripts ?? {})) {
  for (const name of declared)
    if (new RegExp(`(^|[\\s"'])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([\\s"']|$)`).test(cmd)) used.set(name, "package.json scripts");
}

const phantom = [...used].filter(([name]) => !declared.has(name));
const unused = [...declared].filter((name) => !used.has(name) && !ALLOW_UNUSED.has(name));
for (const [name, file] of phantom) console.error(`phantom dependency: "${name}" imported in ${file} but not declared in package.json`);
for (const name of unused)
  console.error(`unused dependency: "${name}" declared in package.json but never imported (or add it to ALLOW_UNUSED in scripts/check-deps.mjs with a reason)`);
if (phantom.length || unused.length) process.exit(1);
console.log(`check-deps: ${used.size} imported packages, all declared; no unused dependencies.`);
