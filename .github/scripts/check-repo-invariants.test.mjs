import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { execFileSync } from "node:child_process";
import {
  checkBgCanvasUsage,
  checkBlocksSubpathExports,
  checkInvalidTailwindTokens,
  checkPackageManager,
  checkUvVersionSync,
  checkWorkspaceDeps,
  runAllChecks,
} from "./check-repo-invariants.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

test("current repository passes all invariant checks", () => {
  assert.deepEqual(runAllChecks(REPO_ROOT), []);
});

test("checkWorkspaceDeps catches non-workspace internal dependency", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inv-ws-"));
  fs.mkdirSync(path.join(tmp, "packages/a"), { recursive: true });
  fs.mkdirSync(path.join(tmp, "apps/web"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ name: "root" }));
  fs.writeFileSync(path.join(tmp, "packages/a/package.json"), JSON.stringify({ name: "@plane/a" }));
  fs.writeFileSync(
    path.join(tmp, "apps/web/package.json"),
    JSON.stringify({ name: "@plane/web", dependencies: { "@plane/a": "^1.0.0" } })
  );
  const errors = checkWorkspaceDeps(tmp);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /must use workspace:\*/);
});

test("checkPackageManager catches yarn.lock and missing pnpm", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inv-pm-"));
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ name: "root" }));
  fs.writeFileSync(path.join(tmp, "yarn.lock"), "");
  const errors = checkPackageManager(tmp);
  assert.equal(errors.length, 2);
});

test("checkUvVersionSync catches mismatch between pyproject.toml and Dockerfile", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inv-uv-"));
  fs.mkdirSync(path.join(tmp, "apps/api"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "apps/api/pyproject.toml"), 'required-version = "==0.12.21"\n');
  fs.writeFileSync(path.join(tmp, "apps/api/Dockerfile.api"), "FROM ghcr.io/astral-sh/uv:0.11.0 AS uv\n");
  const errors = checkUvVersionSync(tmp);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /does not match/);
});

test("checkBlocksSubpathExports forbids root export", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inv-blk-"));
  fs.mkdirSync(path.join(tmp, "packages/blocks"), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, "packages/blocks/package.json"),
    JSON.stringify({ name: "@plane/blocks", exports: { ".": "./dist/index.js" } })
  );
  const errors = checkBlocksSubpathExports(tmp);
  assert.equal(errors.length, 1);
});

test("checkBgCanvasUsage rejects non-root component using bg-canvas", () => {
  const errors = checkBgCanvasUsage(REPO_ROOT, ["apps/web/app/layout.tsx", "apps/web/components/issues/some-card.tsx"]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /some-card\.tsx/);
});

test("setup.sh refuses to overwrite existing .env files without --force", () => {
  const setupSrc = fs.readFileSync(path.join(REPO_ROOT, "setup.sh"), "utf8");
  assert.match(setupSrc, /if \[ -f "\$destination" \] && \[ "\$FORCE" != "true" \]/);
  assert.match(setupSrc, /--force\|-f/);

  // Execute copy_env_file in isolation against a temp dir
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inv-setup-"));
  fs.writeFileSync(path.join(tmp, ".env.example"), "FOO=default\n");
  fs.writeFileSync(path.join(tmp, ".env"), "FOO=secret-local\n");
  const fnBody = setupSrc.slice(setupSrc.indexOf("FORCE=false"), setupSrc.indexOf("# Export character"));
  execFileSync("bash", ["-c", `${fnBody}\ncopy_env_file "${tmp}/.env.example" "${tmp}/.env"`]);
  assert.equal(fs.readFileSync(path.join(tmp, ".env"), "utf8"), "FOO=secret-local\n");

  execFileSync("bash", ["-c", `${fnBody}\nFORCE=true\ncopy_env_file "${tmp}/.env.example" "${tmp}/.env"`]);
  assert.equal(fs.readFileSync(path.join(tmp, ".env"), "utf8"), "FOO=default\n");
});

test("checkInvalidTailwindTokens rejects non-existent bg-subtle token", () => {
  const errors = checkInvalidTailwindTokens(REPO_ROOT, [
    "apps/web/components/milestones/summary.tsx:42: <div className='bg-subtle' />",
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /bg-subtle/);
});
