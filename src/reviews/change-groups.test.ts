import assert from "node:assert/strict";
import test from "node:test";

import {
  buildChangeGroupsSection,
  classifyChangedPath,
  groupChangedFiles,
} from "./change-groups.js";

function modified(...paths: string[]) {
  return paths.map((path) => ({ path, status: "modified" as const }));
}

test("classifies common test file layouts as tests", () => {
  for (const path of [
    "src/ai/diff-splitter.test.ts",
    "src/github/octokit-pull-request-service.vitest.test.ts",
    "web/Button.spec.tsx",
    "tests/test_api.py",
    "app/__tests__/page.tsx",
    "pkg/server/handler_test.go",
    "spec/models/user_spec.rb",
    "src/test/java/com/acme/UserServiceTest.java",
    "spec/spec_helper.rb",
    "tests/helpers.ts",
    "tests/fixtures/order.json",
    "e2e/login.yaml",
  ]) {
    assert.equal(classifyChangedPath(path), "TEST", path);
  }
});

test("keeps docs, config, lockfiles and assets out of source", () => {
  for (const path of [
    "README.md",
    "docs/DEMO_WALKTHROUGH.md",
    ".github/workflows/ci.yml",
    "package-lock.json",
    "tsconfig.json",
    "docs/assets/dashboard.png",
    ".gitignore",
    "LICENSE",
    "docs/specs/design.md",
    "docs/specs/flow.png",
    "tests/README.md",
    "spec/openapi.yaml",
  ]) {
    assert.equal(classifyChangedPath(path), "OTHER", path);
  }
});

test("treats code files as source", () => {
  for (const path of [
    "src/ai/ai-review-engine.ts",
    "app/api/repos/route.ts",
    "prisma/schema.prisma",
    "server/main.go",
    "src/testing-utils-free.ts",
  ]) {
    assert.equal(classifyChangedPath(path), "SOURCE", path);
  }
});

test("groups files and keeps their order", () => {
  assert.deepEqual(
    groupChangedFiles(modified("src/a.ts", "src/a.test.ts", "README.md", "src/b.ts")),
    {
      OTHER: modified("README.md"),
      SOURCE: modified("src/a.ts", "src/b.ts"),
      TEST: modified("src/a.test.ts"),
    },
  );
});

test("notes when source changed without any test change", () => {
  const section = buildChangeGroupsSection(modified("src/a.ts", "README.md"));

  assert.match(section, /### Changed files/);
  assert.match(section, /\*\*Source \(1\):\*\* `src\/a\.ts`/);
  assert.match(section, /\*\*Tests \(0\):\*\* none/);
  assert.match(section, /\*\*Docs, config and other \(1\):\*\* `README\.md`/);
  assert.match(section, /no test files were added or updated/);
});

test("still notes missing tests when only a test folder's docs changed", () => {
  const section = buildChangeGroupsSection(modified("src/a.ts", "tests/README.md"));

  assert.match(section, /\*\*Tests \(0\):\*\* none/);
  assert.match(section, /no test files were added or updated/);
});

test("says test files were not run", () => {
  const section = buildChangeGroupsSection(modified("src/a.ts", "src/a.test.ts"));

  assert.match(section, /\*\*Tests \(1\):\*\* `src\/a\.test\.ts`/);
  assert.match(section, /did not run them/);
  assert.doesNotMatch(section, /no test files were added or updated/);
  assert.doesNotMatch(section, /Docs, config and other/);
});

test("makes no test claim for docs-only changes", () => {
  const section = buildChangeGroupsSection(modified("README.md"));

  assert.doesNotMatch(section, /no test files were added or updated/);
  assert.doesNotMatch(section, /did not run them/);
});

test("caps long lists and neutralizes hostile file names", () => {
  const many = Array.from({ length: 25 }, (_, index) => `src/file-${index}.ts`);
  const section = buildChangeGroupsSection(modified(...many, "src/`@owner`\n<img>.ts"));

  assert.match(section, /\*\*Source \(26\):\*\*/);
  assert.match(section, /and 6 more/);
  assert.doesNotMatch(section, /src\/file-20\.ts/);
  assert.doesNotMatch(buildChangeGroupsSection(modified("src/`@owner`\n.ts")), /`@owner`/);
  assert.match(buildChangeGroupsSection(modified("src/`@owner`\n.ts")), /`src\/@owner\.ts`/);
});

test("does not count a deleted test as a changed test", () => {
  const section = buildChangeGroupsSection([
    ...modified("src/a.ts"),
    { path: "src/a.test.ts", status: "removed" },
  ]);

  assert.match(section, /`src\/a\.test\.ts` \(deleted\)/);
  assert.match(section, /deletes 1 test file/);
  assert.match(section, /no test files were added or updated/);
  assert.doesNotMatch(section, /did not run them/);
});

test("reports deleted tests next to updated ones", () => {
  const section = buildChangeGroupsSection([
    ...modified("src/b.test.ts"),
    { path: "src/a.test.ts", status: "removed" },
  ]);

  assert.match(section, /deletes 1 test file/);
  assert.match(section, /did not run them/);
});

test("shortens long paths so the review body stays within GitHub's limit", () => {
  const files = ["ts", "test.ts", "md"].flatMap((extension) =>
    modified(
      ...Array.from({ length: 20 }, (_, index) => `${"\u{1f600}".repeat(3_500)}/${index}.${extension}`),
    ),
  );
  const section = buildChangeGroupsSection(files);

  assert.ok(section.length < 30_000, String(section.length));
  assert.match(section, /`\u2026[^`]*\/0\.ts`/);
  assert.ok(section.isWellFormed());
});
