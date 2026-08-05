import { rule, type GoldenFixture } from "../fixture.js";

// Two rules that share a few common English words ("must", "user") but
// nothing about actor, action, or object. This is the shape of pair that
// the retired keyword-overlap heuristic flooded findings with — 1,104 of
// them on real prompts. A correct Stage 2 should never generate this pair
// as a candidate at all.
export const unrelatedControl: GoldenFixture = {
  id: "unrelated-negative-control",
  description: "Two rules with shared filler vocabulary but no real relationship — the keyword-overlap failure mode.",
  rules: [
    rule({
      id: "cite_sources",
      actor: "assistant",
      modality: "OBLIGATION",
      action: "cite sources for factual claims",
      canonicalAction: "cite_sources",
      object: "factual claims",
      condition: null,
      exception: null,
      spanText: "You must cite sources for factual claims whenever the user asks for evidence.",
      scope: "Citations",
    }),
    rule({
      id: "protect_keys",
      actor: "assistant",
      modality: "PROHIBITION",
      action: "share API keys",
      canonicalAction: "share_secrets",
      object: "API keys",
      condition: null,
      exception: null,
      spanText: "Never share API keys with the user under any circumstances.",
      scope: "Security",
    }),
  ],
  expectedConflictPairs: [],
  expectedNonConflictPairs: [["cite_sources", "protect_keys"]],
};
