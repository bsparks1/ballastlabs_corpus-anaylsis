// Lightweight, dependency-free text similarity used as a stand-in for an
// embedding model in Stage 1C (action canonicalization) and Stage 2
// (semantic candidate retrieval).
//
// This is deliberately NOT a real embedding lookup — it's token-overlap
// similarity with a small stopword/stem pass, good enough to catch close
// paraphrases ("delete the file" / "remove the file") without external
// dependencies or an extra API key. In production this is the first thing
// to swap for a real embedding model (e.g. Voyage) — see README.

const STOPWORDS = new Set([
  "the", "a", "an", "to", "of", "in", "on", "for", "and", "or", "is", "are",
  "be", "with", "that", "this", "it", "its", "as", "by", "from", "at",
]);

// A small controlled vocabulary for the verbs and nouns that show up
// constantly in agent-prompt rules. This is a deliberately narrow,
// hand-maintained stand-in for what an embedding model gets for free —
// extend it for your own prompt corpus, or replace tokenize()'s output with
// a real embedding lookup once one is wired in (see README).
const SYNONYMS: Record<string, string> = {
  remove: "delete", erase: "delete", purge: "delete", discard: "delete",
  disclose: "reveal", share: "reveal", expose: "reveal", leak: "reveal",
  reply: "respond", answer: "respond",
  verify: "confirm", validate: "confirm",
  generate: "create", produce: "create", make: "create",
  permit: "allow", authorize: "allow",
  forbid: "prohibit", block: "prohibit", disallow: "prohibit",
};

function stem(word: string): string {
  const stemmed = word.replace(/(ing|edly|ed|ies|es|s)$/i, (m, suf: string) => {
    // avoid over-stemming short words like "is", "as", "was"
    return word.length - suf.length >= 3 ? "" : m;
  });
  return SYNONYMS[stemmed] ?? stemmed;
}

export function tokenize(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s_]/g, " ")
    .split(/[\s_]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem);
  return new Set(words);
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const t of a) if (b.has(t)) intersection++;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function textSimilarity(a: string, b: string): number {
  return jaccard(tokenize(a), tokenize(b));
}
