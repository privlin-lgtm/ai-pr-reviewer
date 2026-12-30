import { readPath, splitFiles } from "./diff-splitter.js";
import { classifyChangedPath, type ChangeGroup } from "../reviews/change-groups.js";

export interface FileSelection {
  /** The diff without the skipped files; empty when every file was skipped. */
  diff: string;
  skippedPaths: string[];
}

const SKIPPED_PATH_PATTERNS: RegExp[] = [
  // Lockfiles
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|deno\.lock)$/,
  /(^|\/)(Cargo\.lock|poetry\.lock|uv\.lock|pdm\.lock|Pipfile\.lock|go\.sum|Gemfile\.lock|composer\.lock)$/,
  /(^|\/)(Podfile\.lock|pubspec\.lock|mix\.lock|flake\.lock|packages\.lock\.json|gradle\.lockfile|\.terraform\.lock\.hcl)$/,
  // Minified files and source maps
  /\.min\.(js|mjs|cjs|css)$/,
  /\.(js|mjs|cjs|css)\.map$/,
  // Generated code
  /\.generated\.[^/]+$/,
  /\.(pb\.go|pb\.cc|pb\.h|g\.dart)$/,
  /_pb2(_grpc)?\.pyi?$/,
  // Test snapshots
  /(^|\/)__snapshots__\//,
  /\.snap$/,
  // Vendored code. "vendor" counts only at the root, since apps also use it as a domain word.
  /(^|\/)(node_modules|bower_components)\//,
  /^(vendor|third_party)\//,
];

const REVIEW_ORDER: ChangeGroup[] = ["SOURCE", "TEST", "OTHER"];

/** Decides by name only; it never reads the file. */
export function isSkippedPath(path: string): boolean {
  return SKIPPED_PATH_PATTERNS.some((pattern) => pattern.test(path));
}

/** Removes files a model should not spend its budget on. A file with an unclear name is kept. */
export function selectReviewableFiles(diff: string): FileSelection {
  const kept: string[] = [];
  const skippedPaths: string[] = [];
  for (const file of splitFiles(diff)) {
    const path = readPath(file);
    if (isSkippedPath(path)) {
      skippedPaths.push(path);
    } else {
      kept.push(file);
    }
  }
  return { diff: kept.join(""), skippedPaths };
}

/** Moves source files to the front, so that a size limit drops docs and tests first. */
export function orderByReviewPriority(diff: string): string {
  const files = splitFiles(diff).map((content) => ({
    content,
    rank: REVIEW_ORDER.indexOf(classifyChangedPath(readPath(content))),
  }));
  return files
    .sort((left, right) => left.rank - right.rank)
    .map((file) => file.content)
    .join("");
}
