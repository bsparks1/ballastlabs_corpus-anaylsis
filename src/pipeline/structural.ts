// Stage 1 orchestrator — runs 1A (lexical), 1B (extraction), 1C
// (canonicalization), and 1D (graph + fossils) in sequence and returns the
// typed rule graph that Stage 2 consumes.

import type { AtomicRule, StructuralAnalysis, StructuralStats } from "../types.js";
import { ingest } from "./ingest.js";
import { extractRules } from "./extractRules.js";
import { canonicalizeActions } from "./canonicalize.js";
import { buildRuleGraph, detectFossils, findReferences } from "./graph.js";

const ABSOLUTE_RE = /\b(must not|must|never|always|shall|required to|forbidden|prohibited)\b/gi;
const VAGUE_RE =
  /\b(as appropriate|as needed|when needed|if possible|try to|use (your |good )?judgment|reasonable effort|as necessary|where applicable|generally|typically|usually)\b/gi;

function lexicalStats(sourceText: string, rules: AtomicRule[]): StructuralStats {
  const absoluteRuleCount = rules.filter(
    (r) => r.modality === "OBLIGATION" || r.modality === "PROHIBITION"
  ).length;
  const vagueDirectiveCount = (sourceText.match(VAGUE_RE) ?? []).length;
  const toolReferences = [...new Set(findReferences(sourceText))];

  return {
    instructionCount: rules.length,
    absoluteRuleCount,
    absoluteRuleDensity: rules.length === 0 ? 0 : absoluteRuleCount / rules.length,
    vagueDirectiveCount,
    toolReferences,
    fossils: [], // filled in by caller once graph.ts has run
  };
}

export async function runStructuralAnalysis(
  sourceText: string
): Promise<StructuralAnalysis> {
  const clauses = ingest(sourceText);
  let rules = await extractRules(clauses);
  rules = canonicalizeActions(rules);

  const edges = buildRuleGraph(rules);
  const fossils = detectFossils(rules, sourceText);
  const stats = lexicalStats(sourceText, rules);
  stats.fossils = fossils;

  return { stats, rules, edges };
}

// Exposed for the eval harness / tests, which need lexical stats without a
// live extraction call.
export { lexicalStats, ABSOLUTE_RE, VAGUE_RE };
