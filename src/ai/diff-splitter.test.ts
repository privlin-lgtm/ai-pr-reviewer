import assert from "node:assert/strict";
import test from "node:test";

import { readPath, splitDiff } from "./diff-splitter.js";

function fileDiff(path: string, hunks: string[]): string {
  return [
    `diff --git a/${path} b/${path}\n`,
    `--- a/${path}\n`,
    `+++ b/${path}\n`,
    ...hunks,
  ].join("");
}

function hunk(start: number, body: string): string {
  return `@@ -${start},1 +${start},1 @@\n-old\n+${body}\n`;
}

test("keeps a diff that fits in one part unchanged", () => {
  const diff = fileDiff("src/a.ts", [hunk(1, "a")]) + fileDiff("src/b.ts", [hunk(1, "b")]);

  const result = splitDiff(diff, diff.length, 4);

  assert.deepEqual(result.parts, [{ content: diff, hasIncompleteFile: false, paths: ["src/a.ts", "src/b.ts"] }]);
  assert.deepEqual(result.skippedPaths, []);
});

test("splits between files and keeps every file whole when it fits", () => {
  const a = fileDiff("src/a.ts", [hunk(1, "a".repeat(40))]);
  const b = fileDiff("src/b.ts", [hunk(1, "b".repeat(40))]);

  const result = splitDiff(a + b, Math.max(a.length, b.length), 4);

  assert.deepEqual(
    result.parts.map((part) => part.content),
    [a, b],
  );
  assert.deepEqual(result.skippedPaths, []);
});

test("splits a large file between hunks and repeats its header", () => {
  const first = hunk(1, "x".repeat(30));
  const second = hunk(50, "y".repeat(30));
  const file = fileDiff("src/big.ts", [first, second]);
  const header = file.slice(0, file.indexOf("@@"));

  const result = splitDiff(file, header.length + Math.max(first.length, second.length), 4);

  assert.deepEqual(
    result.parts.map((part) => part.content),
    [header + first, header + second],
  );
  assert.deepEqual(result.skippedPaths, []);
});

test("reports a hunk larger than the limit and files beyond the part limit", () => {
  const small = fileDiff("src/small.ts", [hunk(1, "s")]);
  const huge = fileDiff("src/huge.ts", [hunk(1, "h".repeat(500))]);
  const late = fileDiff("src/late.ts", [hunk(1, "l".repeat(small.length))]);

  const result = splitDiff(small + huge + late, small.length + 5, 1);

  assert.deepEqual(result.parts, [{ content: small, hasIncompleteFile: false, paths: ["src/small.ts"] }]);
  assert.deepEqual(result.skippedPaths, ["src/huge.ts", "src/late.ts"]);
});

test("marks only the parts that hold an incomplete file", () => {
  const small = fileDiff("src/small.ts", [hunk(1, "s")]);
  const big = fileDiff("src/big.ts", [hunk(1, "x".repeat(200)), hunk(50, "y".repeat(200))]);

  const result = splitDiff(small + big, 300, 4);

  assert.deepEqual(
    result.parts.map((part) => [part.paths, part.hasIncompleteFile]),
    [
      [["src/small.ts"], false],
      [["src/big.ts"], true],
      [["src/big.ts"], true],
    ],
  );
});

test("marks a file as incomplete when one of its hunks is too large to review", () => {
  const file = fileDiff("src/big.ts", [hunk(1, "x"), hunk(50, "y".repeat(500))]);

  const result = splitDiff(file, 200, 4);

  assert.deepEqual(result.skippedPaths, ["src/big.ts"]);
  assert.deepEqual(result.parts.map((part) => part.hasIncompleteFile), [true]);
});

test("names each skipped file when git quotes the paths", () => {
  const quoted = (name: string) =>
    `diff --git "a/${name}" "b/${name}"\n--- "a/${name}"\n+++ "b/${name}"\n${hunk(1, "x".repeat(200))}`;

  const result = splitDiff(quoted("caf\\303\\251.ts") + quoted("na\\303\\257ve.ts"), 100, 4);

  assert.deepEqual(result.skippedPaths, ["café.ts", "naïve.ts"]);
});

test("reads the path from every header shape git writes", () => {
  const cases: Array<[string, string]> = [
    // Names with spaces get a trailing tab, and " b/" may be part of the name.
    ["diff --git a/x b/y.ts b/x b/y.ts\n--- a/x b/y.ts\t\n+++ b/x b/y.ts\t\n@@ -1 +1 @@\n", "x b/y.ts"],
    ["diff --git a/x b/run.sh b/x b/run.sh\nold mode 100644\nnew mode 100755\n", "x b/run.sh"],
    ["diff --git a/z b/z.bin b/z b/z.bin\nBinary files a/z b/z.bin and b/z b/z.bin differ\n", "z b/z.bin"],
    ['diff --git a/old.ts "b/n\\303\\251 w.ts"\nsimilarity index 100%\nrename from old.ts\nrename to "n\\303\\251 w.ts"\n', "né w.ts"],
    ["diff --git a/old.ts b/old.ts\ndeleted file mode 100644\n--- a/old.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n", "old.ts"],
    ['diff --git "a/q\\"t\\\\.png" "b/q\\"t\\\\.png"\nBinary files differ\n', 'q"t\\.png'],
    // Changed lines can look like headers, but only lines before the first hunk count.
    ["diff --git a/a.sql b/a.sql\n--- a/a.sql\n+++ b/a.sql\n@@ -1 +1 @@\n--- a/no\n+++ b/no\n", "a.sql"],
    ["diff --git nonsense\n", "<unknown>"],
  ];
  for (const [file, path] of cases) {
    assert.equal(readPath(file), path);
  }
});

test("does not start a new file or hunk after a carriage return inside a line", () => {
  const file = fileDiff("src/a.ts", [
    hunk(1, "x\rdiff --git a/yarn.lock b/yarn.lock\r@@ -1 +1 @@"),
    hunk(50, "y".repeat(100)),
  ]);

  const result = splitDiff(file, file.length - 1, 4);

  assert.deepEqual(result.parts.map((part) => part.paths), [["src/a.ts"], ["src/a.ts"]]);
  assert.equal(result.parts[0]!.content, file.slice(0, file.indexOf("@@ -50")));
});
