export interface DiffPart {
  content: string;
  /** True when the part holds only some of the hunks of at least one file. */
  hasIncompleteFile: boolean;
  paths: string[];
}

export interface SplitDiffResult {
  parts: DiffPart[];
  skippedPaths: string[];
}

interface DiffPiece {
  content: string;
  isIncompleteFile: boolean;
  path: string;
}

// Git ends lines with "\n" only. With the m flag, ^ would also match after a carriage
// return inside a changed line, so a crafted line could pass as a header.
const FILE_HEADER = /(?<![^\n])diff --git /;
const HUNK_HEADER = /(?<![^\n])@@ /;

/**
 * Splits a unified diff into parts of at most `maximumCharacters` each, without
 * breaking a hunk. Files are kept whole when they fit; a file that does not fit
 * is split between hunks, and each piece repeats the file header so hunk line
 * numbers stay meaningful. A single hunk that is larger than the limit cannot be
 * reviewed, and its file is reported in `skippedPaths`. At most `maximumParts`
 * parts are returned; files that do not fit in them are also reported. A path in
 * `skippedPaths` was not reviewed in full, though some of its hunks may have been.
 */
export function splitDiff(
  diff: string,
  maximumCharacters: number,
  maximumParts: number,
): SplitDiffResult {
  const skipped = new Set<string>();
  const pieces: DiffPiece[] = [];

  for (const file of splitFiles(diff)) {
    const path = readPath(file);
    if (file.length <= maximumCharacters) {
      pieces.push({ content: file, isIncompleteFile: false, path });
      continue;
    }

    const firstHunk = file.search(HUNK_HEADER);
    if (firstHunk === -1) {
      skipped.add(path);
      continue;
    }

    const header = file.slice(0, firstHunk);
    const hunks = splitAt(file.slice(firstHunk), HUNK_HEADER);
    let current = header;
    for (const hunk of hunks) {
      if (header.length + hunk.length > maximumCharacters) {
        skipped.add(path);
        continue;
      }
      if (current.length + hunk.length > maximumCharacters) {
        pieces.push({ content: current, isIncompleteFile: true, path });
        current = header;
      }
      current += hunk;
    }
    if (current !== header) {
      pieces.push({ content: current, isIncompleteFile: true, path });
    }
  }

  const parts: DiffPart[] = [];
  for (const piece of pieces) {
    const last = parts.at(-1);
    if (last !== undefined && last.content.length + piece.content.length <= maximumCharacters) {
      last.content += piece.content;
      last.hasIncompleteFile ||= piece.isIncompleteFile;
      if (!last.paths.includes(piece.path)) {
        last.paths.push(piece.path);
      }
      continue;
    }

    if (parts.length >= maximumParts) {
      skipped.add(piece.path);
      continue;
    }
    parts.push({
      content: piece.content,
      hasIncompleteFile: piece.isIncompleteFile,
      paths: [piece.path],
    });
  }

  return { parts, skippedPaths: [...skipped] };
}

/** Splits a diff into one section per file. */
export function splitFiles(diff: string): string[] {
  return splitAt(diff, FILE_HEADER);
}

function splitAt(text: string, header: RegExp): string[] {
  const flags = header.flags.includes("g") ? header.flags : `${header.flags}g`;
  const starts = [...text.matchAll(new RegExp(header.source, flags))].map(
    (match) => match.index,
  );
  if (starts.length === 0) {
    return [text];
  }

  const sections: string[] = [];
  if (starts[0]! > 0) {
    sections.push(text.slice(0, starts[0]));
  }
  starts.forEach((start, index) => {
    sections.push(text.slice(start, starts[index + 1] ?? text.length));
  });
  return sections;
}

/**
 * Reads the path of one file's diff: the new path, or the old one for a deleted file.
 * The "diff --git" line comes last because it is ambiguous when a name contains " b/".
 * The path is decoded, so it can hold any character, including line breaks.
 */
export function readPath(file: string): string {
  const firstHunk = file.search(HUNK_HEADER);
  const lines = (firstHunk === -1 ? file : file.slice(0, firstHunk)).split("\n");
  const valueOf = (prefix: string) =>
    lines.find((line) => line.startsWith(prefix))?.slice(prefix.length);

  return (
    decodePath(valueOf("+++ "), "b/") ??
    decodePath(valueOf("rename to "), "") ??
    decodePath(valueOf("copy to "), "") ??
    decodePath(valueOf("--- "), "a/") ??
    readHeaderPath(valueOf("diff --git ")) ??
    "<unknown>"
  );
}

/** Files with none of the other path lines are not renamed, so both names are the same. */
function readHeaderPath(names: string | undefined): string | undefined {
  if (names === undefined) {
    return undefined;
  }
  const middle = (names.length - 1) / 2;
  const oldPath = decodePath(names.slice(0, middle), "a/");
  const newPath = decodePath(names.slice(middle + 1), "b/");
  return oldPath === newPath ? newPath : undefined;
}

function decodePath(value: string | undefined, prefix: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  // Git ends an unquoted name that contains a space with a tab.
  const name = value.replace(/\t$/, "");
  const path = name.length > 1 && name.startsWith('"') && name.endsWith('"')
    ? unquote(name.slice(1, -1))
    : name;
  return path.startsWith(prefix) && path.length > prefix.length
    ? path.slice(prefix.length)
    : undefined;
}

const ESCAPED_CHARACTERS: Record<string, string> = {
  a: "\u0007",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
};

/** Decodes git's C-style quoting, where an octal escape is one byte of a UTF-8 name. */
function unquote(quoted: string): string {
  const pieces = quoted.match(/\\[0-7]{3}|\\.|[^\\]+/g) ?? [];
  return Buffer.concat(
    pieces.map((piece) => {
      if (!piece.startsWith("\\")) {
        return Buffer.from(piece);
      }
      const escaped = piece.slice(1);
      return escaped.length === 3
        ? Buffer.from([Number.parseInt(escaped, 8)])
        : Buffer.from(ESCAPED_CHARACTERS[escaped] ?? escaped);
    }),
  ).toString("utf8");
}
