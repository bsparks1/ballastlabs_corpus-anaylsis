import { test } from "node:test";
import assert from "node:assert/strict";
import { ingest } from "./ingest.js";

test("splits list items into separate clauses with heading paths", () => {
  const text = `# Instructions\n\n## Safety\n- Never delete a file without confirmation.\n- Never share secrets.\n\n## Cleanup\n- Always clean up temp files.\n`;
  const clauses = ingest(text);

  const texts = clauses.map((c) => c.text);
  assert.ok(texts.some((t) => t.includes("Never delete a file")));
  assert.ok(texts.some((t) => t.includes("Never share secrets")));
  assert.ok(texts.some((t) => t.includes("Always clean up temp files")));

  const safetyClause = clauses.find((c) => c.text.includes("Never delete"));
  assert.equal(safetyClause?.span.headingPath, "Instructions > Safety");
});

test("preserves code fences without splitting their contents into clauses", () => {
  const text = "# Doc\n\n```\n- not a real rule\n- neither is this\n```\n\n- but this is\n";
  const clauses = ingest(text);
  const codeClause = clauses.find((c) => c.text.includes("```"));
  assert.ok(codeClause, "code fence should stay as one clause");
  assert.ok(codeClause!.text.includes("not a real rule"));
  assert.ok(clauses.some((c) => c.text === "- but this is"));
});

test("tracks line numbers", () => {
  const text = "line1\nline2\n\n- item\n";
  const clauses = ingest(text);
  const item = clauses.find((c) => c.text.includes("item"));
  assert.equal(item?.span.startLine, 4);
});
