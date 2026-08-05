import { test } from "node:test";
import assert from "node:assert/strict";
import { textSimilarity, jaccard, tokenize } from "./textSimilarity.js";

test("identical phrases score 1", () => {
  assert.equal(textSimilarity("delete the file", "delete the file"), 1);
});

test("synonym normalization merges remove/erase into delete", () => {
  const a = tokenize("remove the file");
  const b = tokenize("erase the file");
  assert.ok(a.has("delete"));
  assert.ok(b.has("delete"));
});

test("unrelated phrases score low", () => {
  const sim = textSimilarity("cite sources for factual claims", "share API keys with the user");
  assert.ok(sim < 0.2, `expected low similarity, got ${sim}`);
});

test("jaccard of empty sets is 0", () => {
  assert.equal(jaccard(new Set(), new Set()), 0);
});
