import assert from "node:assert/strict";
import test from "node:test";

import {
  buildChangeGroupsSection,
  classifyChangedPath,
  groupChangedPaths,
} from "./change-groups.js";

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

test("groups paths and keeps their order", () => {
  assert.deepEqual(
    groupChangedPaths(["src/a.ts", "src/a.test.ts", "README.md", "src/b.ts"]),
    {
      OTHER: ["README.md"],
      SOURCE: ["src/a.ts", "src/b.ts"],
      TEST: ["src/a.test.ts"],
    },
  );
});

test("notes when source changed without any test change", () => {
  const section = buildChangeGroupsSection(["src/a.ts", "README.md"]);

  assert.match(section, /### Changed files/);
  assert.match(section, /\*\*Source \(1\):\*\* `src\/a\.ts`/);
  assert.match(section, /\*\*Tests \(0\):\*\* none/);
  assert.match(section, /\*\*Docs, config and other \(1\):\*\* `README\.md`/);
  assert.match(section, /no test files changed/);
});

test("says test files were read, not run", () => {
  const section = buildChangeGroupsSection(["src/a.ts", "src/a.test.ts"]);

  assert.match(section, /\*\*Tests \(1\):\*\* `src\/a\.test\.ts`/);
  assert.match(section, /did not run them/);
  assert.doesNotMatch(section, /no test files changed/);
  assert.doesNotMatch(section, /Docs, config and other/);
});

test("makes no test claim for docs-only changes", () => {
  const section = buildChangeGroupsSection(["README.md"]);

  assert.doesNotMatch(section, /no test files changed/);
  assert.doesNotMatch(section, /did not run them/);
});

test("caps long lists and neutralizes hostile file names", () => {
  const many = Array.from({ length: 25 }, (_, index) => `src/file-${index}.ts`);
  const section = buildChangeGroupsSection([...many, "src/`@owner`\n<img>.ts"]);

  assert.match(section, /\*\*Source \(26\):\*\*/);
  assert.match(section, /and 6 more/);
  assert.doesNotMatch(section, /src\/file-20\.ts/);
  assert.doesNotMatch(buildChangeGroupsSection(["src/`@owner`\n.ts"]), /`@owner`/);
  assert.match(buildChangeGroupsSection(["src/`@owner`\n.ts"]), /`src\/@owner\.ts`/);
});
