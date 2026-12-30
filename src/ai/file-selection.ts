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
    if (path !== undefined && isSkippedPath(path)) {
      skippedPaths.push(path);
    } else {
      kept.push(file);
    }
  }
  return { diff: kept.join(""), skippedPaths };
}

/** Moves source files to the front, so that a size limit drops docs and tests first. */
export function orderByReviewPriority(diff: string): string {
  const files = splitFiles(diff).map((content) => {
    const path = readPath(content);
    return {
      content,
      rank: REVIEW_ORDER.indexOf(path === undefined ? "SOURCE" : classifyChangedPath(path)),
    };
  });
  return files
    .sort((left, right) => left.rank - right.rank)
    .map((file) => file.content)
    .join("");
}

function splitFiles(diff: string): string[] {
  return diff.split(/^(?=diff --git )/m);
}

/**
 * Reads a file's new path, or its old one when it was deleted. The "diff --git" line is
 * ambiguous when a name contains " b/", so it is used only when both halves match.
 */
function readPath(file: string): string | undefined {
  const firstHunk = file.search(/^@@ /m);
  const header = firstHunk === -1 ? file : file.slice(0, firstHunk);
  const field = (name: string) => {
    const line = new RegExp(`^${name} (.+?)\\t?$`, "m").exec(header)?.[1];
    return line === undefined ? undefined : unquote(line);
  };

  const newPath = field("\\+\\+\\+");
  if (newPath !== undefined) {
    return (newPath === "/dev/null" ? field("---") : newPath)?.replace(/^[ab]\//, "");
  }
  const movedPath = field("rename to") ?? field("copy to");
  if (movedPath !== undefined) {
    return movedPath;
  }

  const names = /^diff --git (.+)$/m.exec(header)?.[1] ?? "";
  const middle = (names.length - 1) / 2;
  const oldName = unquote(names.slice(0, middle));
  const newName = unquote(names.slice(middle + 1));
  return names[middle] === " " && oldName.slice(2) === newName.slice(2)
    ? newName.slice(2)
    : undefined;
}

/** Undoes git's quoting, which writes special and non-ASCII bytes as C-style escapes. */
function unquote(name: string): string {
  if (!name.startsWith('"') || !name.endsWith('"')) {
    return name;
  }
  const escapes: Record<string, string> = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v" };
  const bytes = name
    .slice(1, -1)
    .replace(/[^\x00-\x7f]+/g, (text) => Buffer.from(text, "utf8").toString("latin1"))
    .replace(/\\([0-7]{3}|.)/g, (_, code: string) =>
      code.length === 3 ? String.fromCharCode(parseInt(code, 8)) : (escapes[code] ?? code),
    );
  return Buffer.from(bytes, "latin1").toString("utf8");
}
