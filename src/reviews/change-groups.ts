export type ChangeGroup = "SOURCE" | "TEST" | "OTHER";

export interface GroupedChanges {
  OTHER: string[];
  SOURCE: string[];
  TEST: string[];
}

const MAXIMUM_LISTED_PATHS = 20;

const TEST_PATH_PATTERNS: RegExp[] = [
  /(^|\/)(__tests__|__mocks__|tests?|specs?|e2e|cypress|playwright)\//i,
  /\.(test|spec|e2e)\.[cm]?[jt]sx?$/i,
  /(^|\/)test_[^/]+\.py$/i,
  /_test\.(py|go|rb|exs?)$/i,
  /_spec\.rb$/i,
  /Tests?\.(java|kt|cs|swift|scala)$/,
];

const OTHER_PATH_PATTERNS: RegExp[] = [
  /\.(md|mdx|rst|txt|adoc)$/i,
  /(^|\/)(docs?|\.github)\//i,
  /(^|\/)(LICENSE|NOTICE|CHANGELOG|CODEOWNERS)(\.[^/]*)?$/i,
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|go\.sum|Gemfile\.lock|composer\.lock)$/i,
  /\.(json|ya?ml|toml|ini|cfg|conf|env\.example)$/i,
  /\.(png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot|pdf)$/i,
  /(^|\/)\.[^/]*(rc|ignore)(\.[^/]*)?$/i,
];

/** Classifies a changed path by its name only; it never reads the file. */
export function classifyChangedPath(path: string): ChangeGroup {
  if (TEST_PATH_PATTERNS.some((pattern) => pattern.test(path))) {
    return "TEST";
  }
  if (OTHER_PATH_PATTERNS.some((pattern) => pattern.test(path))) {
    return "OTHER";
  }
  return "SOURCE";
}

export function groupChangedPaths(paths: string[]): GroupedChanges {
  const groups: GroupedChanges = { OTHER: [], SOURCE: [], TEST: [] };
  for (const path of paths) {
    groups[classifyChangedPath(path)].push(path);
  }
  return groups;
}

/**
 * Renders the changed files as separate source, test and other lists for the review body.
 * Paths come from GitHub, so they are shown as code spans with backticks and control
 * characters removed, which keeps mentions, links and HTML inert.
 */
export function buildChangeGroupsSection(paths: string[]): string {
  const groups = groupChangedPaths(paths);
  const lines = ["### Changed files", ""];
  lines.push(formatGroup("Source", groups.SOURCE));
  lines.push(formatGroup("Tests", groups.TEST));
  if (groups.OTHER.length > 0) {
    lines.push(formatGroup("Docs, config and other", groups.OTHER));
  }

  lines.push("");
  if (groups.SOURCE.length > 0 && groups.TEST.length === 0) {
    lines.push("Source files changed, but no test files changed in this pull request.");
  } else if (groups.TEST.length > 0) {
    lines.push(
      "Test files show what behaviour is expected. This review read them but did not run them, so it does not show that they pass.",
    );
  }

  return lines.join("\n").trimEnd();
}

function formatGroup(label: string, paths: string[]): string {
  if (paths.length === 0) {
    return `- **${label} (0):** none`;
  }

  const listed = paths.slice(0, MAXIMUM_LISTED_PATHS).map(formatPath).join(", ");
  const more = paths.length - MAXIMUM_LISTED_PATHS;
  return `- **${label} (${paths.length}):** ${listed}${more > 0 ? ` and ${more} more` : ""}`;
}

function formatPath(path: string): string {
  const cleaned = path.replace(/[\u0000-\u001f\u007f`]/g, "");
  return `\`${cleaned.length > 0 ? cleaned : "?"}\``;
}
