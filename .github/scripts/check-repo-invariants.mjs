#!/usr/bin/env node
/**
 * Executable repository invariants replacing prose rules from AGENTS.md,
 * packages/tailwind-config/AGENTS.md, and .github/instructions/*.md.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const BG_CANVAS_ALLOWLIST = new Set([
  "apps/admin/app/root.tsx",
  "apps/live/src/lib/pdf/colors.ts",
  "apps/web/app/(all)/onboarding/page.tsx",
  "apps/web/app/layout.tsx",
  "apps/web/components/common/app-loader.tsx",
  "apps/web/components/navigation/app-rail-root.tsx",
  "apps/web/components/navigation/top-navigation-root.tsx",
  "apps/web/components/oauth/consent.tsx",
  "apps/web/components/workspace/content-wrapper.tsx",
]);

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function listWorkspacePackageJsons(rootDir) {
  const results = [];
  const rootPkg = path.join(rootDir, "package.json");
  if (fs.existsSync(rootPkg)) results.push(rootPkg);
  for (const dir of ["apps", "packages"]) {
    const base = path.join(rootDir, dir);
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkgPath = path.join(base, entry.name, "package.json");
      if (fs.existsSync(pkgPath)) results.push(pkgPath);
    }
  }
  return results;
}

export function checkWorkspaceDeps(rootDir) {
  const errors = [];
  const pkgPaths = listWorkspacePackageJsons(rootDir);
  const internalNames = new Set();
  for (const p of pkgPaths) {
    const pkg = readJson(p);
    if (pkg.name && p !== path.join(rootDir, "package.json")) {
      internalNames.add(pkg.name);
    }
  }
  for (const p of pkgPaths) {
    const pkg = readJson(p);
    const rel = path.relative(rootDir, p);
    for (const section of ["dependencies", "devDependencies", "peerDependencies"]) {
      const deps = pkg[section];
      if (!deps) continue;
      for (const [name, version] of Object.entries(deps)) {
        if (internalNames.has(name) && !String(version).startsWith("workspace:")) {
          errors.push(`${rel} [${section}]: internal package "${name}" must use workspace:* (got "${version}")`);
        }
      }
    }
  }
  return errors;
}

export function checkPackageManager(rootDir) {
  const errors = [];
  const rootPkg = readJson(path.join(rootDir, "package.json"));
  if (!String(rootPkg.packageManager || "").startsWith("pnpm@")) {
    errors.push(`package.json: "packageManager" must declare pnpm@...`);
  }
  for (const forbidden of ["package-lock.json", "yarn.lock"]) {
    if (fs.existsSync(path.join(rootDir, forbidden))) {
      errors.push(`${forbidden}: forbidden lockfile present (repo uses pnpm-lock.yaml)`);
    }
  }
  return errors;
}

export function checkUvVersionSync(rootDir) {
  const errors = [];
  const pyprojectPath = path.join(rootDir, "apps/api/pyproject.toml");
  if (!fs.existsSync(pyprojectPath)) return errors;

  const pyproject = fs.readFileSync(pyprojectPath, "utf8");
  const match = pyproject.match(/required-version\s*=\s*"==([^"]+)"/);
  if (!match) {
    errors.push(`apps/api/pyproject.toml: missing exact required-version = "==X.Y.Z"`);
    return errors;
  }
  const expected = match[1];

  for (const df of ["apps/api/Dockerfile.api", "apps/api/Dockerfile.dev"]) {
    const dfPath = path.join(rootDir, df);
    if (!fs.existsSync(dfPath)) continue;
    const content = fs.readFileSync(dfPath, "utf8");
    const dfMatch = content.match(/ghcr\.io\/astral-sh\/uv:([0-9]+\.[0-9]+\.[0-9]+)/);
    if (!dfMatch) {
      errors.push(`${df}: missing ghcr.io/astral-sh/uv:<version> image pin`);
    } else if (dfMatch[1] !== expected) {
      errors.push(`${df}: uv image version ${dfMatch[1]} does not match apps/api/pyproject.toml (${expected})`);
    }
  }
  return errors;
}

export function checkBlocksSubpathExports(rootDir) {
  const errors = [];
  const blocksPkgPath = path.join(rootDir, "packages/blocks/package.json");
  if (!fs.existsSync(blocksPkgPath)) return errors;
  const pkg = readJson(blocksPkgPath);
  if (!pkg.exports || typeof pkg.exports !== "object") {
    errors.push(`packages/blocks/package.json: must define subpath "exports"`);
  } else if ("." in pkg.exports) {
    errors.push(`packages/blocks/package.json: root "." export is forbidden; use subpath exports only`);
  }
  return errors;
}

export function checkBgCanvasUsage(rootDir, filesWithMatches = null) {
  const errors = [];
  let matches = filesWithMatches;
  if (matches === null) {
    try {
      const out = execFileSync("git", ["grep", "-l", "\\bbg-canvas\\b", "--", "apps/", "packages/"], {
        cwd: rootDir,
        encoding: "utf8",
      });
      matches = out
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    } catch (err) {
      if (err.status === 1) {
        matches = [];
      } else {
        throw err;
      }
    }
  }
  for (const file of matches) {
    if (file.startsWith("packages/tailwind-config/")) continue;
    if (!BG_CANVAS_ALLOWLIST.has(file)) {
      errors.push(
        `${file}: "bg-canvas" is restricted to root/shell containers (use bg-surface-* or bg-layer-* instead)`
      );
    }
  }
  return errors;
}

export function checkInvalidTailwindTokens(rootDir, matches = null) {
  const errors = [];
  let found = matches;
  if (found === null) {
    try {
      const out = execFileSync(
        "git",
        ["grep", "-nE", "(^|[^a-zA-Z0-9-])bg-subtle([^a-zA-Z0-9-]|$)", "--", "apps/", "packages/"],
        { cwd: rootDir, encoding: "utf8" }
      );
      found = out
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    } catch (err) {
      if (err.status === 1) {
        found = [];
      } else {
        throw err;
      }
    }
  }
  for (const line of found) {
    if (line.startsWith("packages/tailwind-config/")) continue;
    errors.push(`${line}: "bg-subtle" is not a defined Plane token (use border-subtle, bg-subtle-1, or bg-layer-*)`);
  }
  return errors;
}

export function runAllChecks(rootDir = process.cwd()) {
  return [
    ...checkWorkspaceDeps(rootDir),
    ...checkPackageManager(rootDir),
    ...checkUvVersionSync(rootDir),
    ...checkBlocksSubpathExports(rootDir),
    ...checkBgCanvasUsage(rootDir),
    ...checkInvalidTailwindTokens(rootDir),
  ];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const errors = runAllChecks(process.cwd());
  if (errors.length > 0) {
    console.error("Repository invariant check failed:\n" + errors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }
  console.log("All repository invariant checks passed.");
}
