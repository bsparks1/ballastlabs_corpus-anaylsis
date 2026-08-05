// Stage 0 — Ingest & normalize.
//
// Turns raw prompt text into addressable "clauses": paragraph- or list-item-
// sized chunks, each tagged with its line range and heading path. Every
// downstream finding cites one of these spans instead of a paraphrase.

import type { SourceSpan } from "../types.js";

export interface Clause {
  text: string;
  span: SourceSpan;
}

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
// Matches "- x", "* x", "1. x", "1) x" list markers (with leading indent).
const LIST_ITEM_RE = /^(\s*)([-*]|\d+[.)])\s+(.*)$/;

export function ingest(sourceText: string): Clause[] {
  const lines = sourceText.replace(/\r\n/g, "\n").split("\n");
  const headingStack: { level: number; title: string }[] = [];
  const clauses: Clause[] = [];

  let buffer: string[] = [];
  let bufferStart = 0;
  let inCodeFence = false;

  const flush = (endLine: number) => {
    if (buffer.length === 0) return;
    const text = buffer.join("\n").trim();
    if (text.length > 0) {
      clauses.push({
        text,
        span: {
          startLine: bufferStart,
          endLine,
          headingPath: headingStack.map((h) => h.title).join(" > "),
          text,
        },
      });
    }
    buffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i] ?? "";
    const line = raw;

    if (/^```/.test(line.trim())) {
      inCodeFence = !inCodeFence;
      buffer.push(line);
      continue;
    }
    if (inCodeFence) {
      buffer.push(line);
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      flush(lineNo - 1);
      const level = heading[1]?.length ?? 1;
      const title = (heading[2] ?? "").trim();
      while (
        headingStack.length > 0 &&
        (headingStack[headingStack.length - 1]?.level ?? 0) >= level
      ) {
        headingStack.pop();
      }
      headingStack.push({ level, title });
      continue;
    }

    const listItem = LIST_ITEM_RE.exec(line);
    const isBlank = line.trim().length === 0;

    if (listItem) {
      // Each top-level list item is its own clause — this is where most
      // atomic rules live in a prompt like this one.
      flush(lineNo - 1);
      bufferStart = lineNo;
      buffer.push(line);
      continue;
    }

    if (isBlank) {
      flush(lineNo - 1);
      bufferStart = lineNo + 1;
      continue;
    }

    if (buffer.length === 0) bufferStart = lineNo;
    buffer.push(line);
  }
  flush(lines.length);

  return clauses;
}
