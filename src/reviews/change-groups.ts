import type { ChangedFile } from "../github/types.js";

export type ChangeGroup = "SOURCE" | "TEST" | "OTHER";

type ListedFile = Pick<ChangedFile, "path" | "status">;

const MAXIMUM_LISTED_PATHS = 20;
const MAXIMUM_PATH_CHARACTERS = 200;

const TEST_NAME_PATTERNS: RegExp[] = [
  /\.(test|spec|e2e)\.[cm]?[jt]sx?$/i,
  /(^|\/)test_[^/]+\.py$/i,
  /_test\.(py|go|rb|exs?)$/i,
  /_spec\.rb$/i,
  /Tests?\.(java|kt|cs|swift|scala)$/,
];

const DOCUMENT_PATTERN = /\.(md|mdx|rst|adoc)$/i;

/** Everything here but documents counts as a test, because fixtures are often data files. */
const TEST_FOLDER_PATTERN = /(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright)\//i;

/** "spec" can also mean a specification, such as spec/openapi.yaml, so only code counts. */
const SPEC_FOLDER_PATTERN = /(^|\/)specs?\//i;

const OTHER_PATH_PATTERNS: RegExp[] = [
  /\.txt$/i,
  /(^|\/)(docs?|\.github)\//i,
  /(^|\/)(LICENSE|NOTICE|CHANGELOG|CODEOWNERS)(\.[^/]*)?$/i,
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|go\.sum|Gemfile\.lock|composer\.lock)$/i,
  /\.(json|ya?ml|toml|ini|cfg|conf|env\.example)$/i,
  /\.(png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot|pdf)$/i,
  /(^|\/)\.[^/]*(rc|ignore)(\.[^/]*)?$/i,
];

/** Classifies a changed path by its name only; it never reads the file. */
export function classifyChangedPath(path: string): ChangeGroup {
  if (TEST_NAME_PATTERNS.some((pattern) => pattern.test(path))) {
    return "TEST";
  }
  if (DOCUMENT_PATTERN.test(path)) {
    return "OTHER";
  }
  if (TEST_FOLDER_PATTERN.test(path)) {
    return "TEST";
  }
  if (OTHER_PATH_PATTERNS.some((pattern) => pattern.test(path))) {
    return "OTHER";
  }
  return SPEC_FOLDER_PATTERN.test(path) ? "TEST" : "SOURCE";
}

export function groupChangedFiles<File extends { path: string }>(
  files: File[],
): Record<ChangeGroup, File[]> {
  const groups: Record<ChangeGroup, File[]> = { OTHER: [], SOURCE: [], TEST: [] };
  for (const file of files) {
    groups[classifyChangedPath(file.path)].push(file);
  }
  return groups;
}

/**
 * Renders the changed files as separate source, test and other lists for the review body.
 * Paths come from GitHub, so they are shown as code spans with backticks and control
 * characters removed, which keeps mentions, links and HTML inert. Long paths are shortened,
 * so that crafted file names cannot push the review over GitHub's body size limit.
 */
export function buildChangeGroupsSection(files: ListedFile[]): string {
  const groups = groupChangedFiles(files);
  const lines = ["### Changed files", ""];
  lines.push(formatGroup("Source", groups.SOURCE));
  lines.push(formatGroup("Tests", groups.TEST));
  if (groups.OTHER.length > 0) {
    lines.push(formatGroup("Docs, config and other", groups.OTHER));
  }

  const deletedTests = groups.TEST.filter((file) => file.status === "removed").length;
  const notes: string[] = [];
  if (deletedTests > 0) {
    notes.push(`This pull request deletes ${deletedTests} test file(s).`);
  }
  if (groups.TEST.length > deletedTests) {
    notes.push(
      "Test files show what behaviour is expected. This review did not run them, so it does not show that they pass.",
    );
  } else if (groups.SOURCE.length > 0) {
    notes.push("Source files changed, but no test files were added or updated.");
  }
  if (notes.length > 0) {
    lines.push("", notes.join(" "));
  }

  return lines.join("\n");
}

function formatGroup(label: string, files: ListedFile[]): string {
  if (files.length === 0) {
    return `- **${label} (0):** none`;
  }

  const listed = files.slice(0, MAXIMUM_LISTED_PATHS).map(formatFile).join(", ");
  const more = files.length - MAXIMUM_LISTED_PATHS;
  return `- **${label} (${files.length}):** ${listed}${more > 0 ? ` and ${more} more` : ""}`;
}

function formatFile(file: ListedFile): string {
  return `${formatPath(file.path)}${file.status === "removed" ? " (deleted)" : ""}`;
}

/** Shows a path from a pull request as an inert, shortened code span. */
export function formatPath(path: string): string {
  const characters = [...path.replace(/[\u0000-\u001f\u007f`]/g, "")];
  const shown =
    characters.length <= MAXIMUM_PATH_CHARACTERS
      ? characters.join("")
      : `\u2026${characters.slice(1 - MAXIMUM_PATH_CHARACTERS).join("")}`;
  return `\`${shown || "?"}\``;
}
