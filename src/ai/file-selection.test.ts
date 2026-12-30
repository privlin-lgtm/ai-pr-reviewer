import assert from "node:assert/strict";
import test from "node:test";

import { isSkippedPath, orderByReviewPriority, selectReviewableFiles } from "./file-selection.js";

function fileDiff(path: string, body = "@@ -1 +1 @@\n-a\n+b\n"): string {
  return `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${body}`;
}

test("skips lockfiles, minified, generated, snapshot and vendored files", () => {
  for (const path of [
    "package-lock.json",
    "packages/ui/pnpm-lock.yaml",
    "Cargo.lock",
    "go.sum",
    "public/app.min.js",
    "public/app.js.map",
    "src/api.generated.ts",
    "proto/user.pb.go",
    "proto/user_pb2.py",
    "src/__snapshots__/page.test.tsx.snap",
    "node_modules/left-pad/index.js",
    "packages/ui/node_modules/x/index.js",
    "vendor/github.com/pkg/errors/errors.go",
  ]) {
    assert.equal(isSkippedPath(path), true, path);
  }
});

test("keeps source, tests, manifests and lookalike names", () => {
  for (const path of [
    "src/auth/login.ts",
    "src/auth/login.test.ts",
    "package.json",
    "src/package-lock.json.ts",
    "src/lock.ts",
    "src/vendor/profile.ts",
    "app/vendors/page.tsx",
    "src/generated-report.ts",
    "src/snapshots/list.ts",
  ]) {
    assert.equal(isSkippedPath(path), false, path);
  }
});

test("removes skipped files from the diff and names them", () => {
  const source = fileDiff("src/a.ts");
  const selection = selectReviewableFiles(
    fileDiff("package-lock.json") + source + fileDiff("dist/app.min.js"),
  );

  assert.equal(selection.diff, source);
  assert.deepEqual(selection.skippedPaths, ["package-lock.json", "dist/app.min.js"]);
});

test("returns the diff unchanged when nothing is skipped", () => {
  const diff = fileDiff("src/b.ts") + fileDiff("src/a.ts");

  assert.deepEqual(selectReviewableFiles(diff), { diff, skippedPaths: [] });
});

test("judges a renamed file by its new name", () => {
  const rename = (from: string, to: string) =>
    `diff --git a/${from} b/${to}\nsimilarity index 90%\nrename from ${from}\nrename to ${to}\n`;

  assert.deepEqual(
    selectReviewableFiles(rename("package-lock.json", "src/evil.ts")).skippedPaths,
    [],
  );
  assert.deepEqual(selectReviewableFiles(rename("old.lock", "yarn.lock")).skippedPaths, [
    "yarn.lock",
  ]);
});

test("reviews a file whose name is made to look like a lockfile in the diff header", () => {
  const path = "package-lock.json b/evil.ts";
  const binaryOrEmpty = `diff --git a/${path} b/${path}\nnew file mode 100644\n`;

  assert.deepEqual(selectReviewableFiles(fileDiff(path)).skippedPaths, []);
  assert.deepEqual(selectReviewableFiles(binaryOrEmpty).skippedPaths, []);
});

test("does not read paths from the changed lines", () => {
  const diff = fileDiff("src/a.ts", "@@ -1 +1,2 @@\n-a\n+++ b/package-lock.json\n+rename to yarn.lock\n");

  assert.deepEqual(selectReviewableFiles(diff).skippedPaths, []);
});

test("keeps code after a carriage return that imitates a skipped file", () => {
  const diff = fileDiff(
    "src/a.ts",
    "@@ -1 +1,2 @@\n-a\n+b\rdiff --git a/yarn.lock b/yarn.lock\n+stealSecrets();\n",
  );

  assert.deepEqual(selectReviewableFiles(diff), { diff, skippedPaths: [] });
});

test("names deleted and non-ASCII skipped files", () => {
  const deleted =
    "diff --git a/yarn.lock b/yarn.lock\ndeleted file mode 100644\n--- a/yarn.lock\n+++ /dev/null\n@@ -1 +0,0 @@\n-a\n";
  const quoted = String.raw`"b/caf\303\251/yarn.lock"`;
  const nonAscii = `diff --git ${quoted.replace("b/", "a/")} ${quoted}\n--- ${quoted.replace("b/", "a/")}\n+++ ${quoted}\n@@ -1 +1 @@\n-a\n+b\n`;

  assert.deepEqual(selectReviewableFiles(deleted + nonAscii).skippedPaths, [
    "yarn.lock",
    "café/yarn.lock",
  ]);
});

test("puts source first, then tests, then other files, keeping their order", () => {
  const docs = fileDiff("README.md");
  const testFile = fileDiff("src/a.test.ts");
  const sourceB = fileDiff("src/b.ts");
  const sourceA = fileDiff("src/a.ts");

  assert.equal(
    orderByReviewPriority(docs + testFile + sourceB + sourceA),
    sourceB + sourceA + testFile + docs,
  );
});
