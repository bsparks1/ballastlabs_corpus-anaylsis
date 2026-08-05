// Stage 2 — Candidate generation.
//
// The layer that replaces the retired keyword-overlap heuristic. Keyword
// overlap over-fired (1,104 false positives) because it asked one cheap
// pass to both find every candidate AND reject the noise. This stage splits
// that into four deterministic filters, each cutting volume before the next
// (and, eventually, before any judge call):
//
//   structural overlap  -> from the Stage 1D rule graph (same actor+action+scope)
//   semantic similarity -> token-overlap nearest-neighbor retrieval (embedding stand-in)
//   modality contrast   -> can these modalities even collide?
//   trigger cooccurrence -> can both conditions hold at once?

import { nanoid } from "nanoid";
import type { AtomicRule, Candidate, CandidateReason, RuleGraphEdge } from "../types.js";
import { actionTokens } from "./canonicalize.js";
import { jaccard } from "./textSimilarity.js";
import { config } from "../config.js";

const NEGATION_CUES = ["not", "never", "un", "non", "isn't", "aren't", "doesn't", "don't"];

function stripNegation(token: string): { base: string; negated: boolean } {
  const lower = token.toLowerCase();
  for (const cue of ["un", "non"]) {
    if (lower.startsWith(cue) && lower.length > cue.length + 2) {
      return { base: lower.slice(cue.length), negated: true };
    }
  }
  return { base: lower, negated: false };
}

/**
 * Conservative on purpose: only returns false (mutually exclusive) when we
 * find real evidence — a shared concept where one side negates it. Anything
 * ambiguous defaults to true, because Stage 2's job is recall; precision is
 * Stage 3/4's job.
 */
export function triggersCanCooccur(
  conditionA: string | null,
  conditionB: string | null
): boolean {
  if (!conditionA || !conditionB) return true;

  const wordsA = conditionA.toLowerCase().split(/\s+/);
  const wordsB = conditionB.toLowerCase().split(/\s+/);
  const hasNegationCueA = NEGATION_CUES.some((c) => wordsA.includes(c));
  const hasNegationCueB = NEGATION_CUES.some((c) => wordsB.includes(c));
  if (!hasNegationCueA && !hasNegationCueB) return true;

  const normA = new Set(wordsA.map((w) => stripNegation(w).base));
  const normB = new Set(wordsB.map((w) => stripNegation(w).base));
  let sharedConcept = false;
  for (const w of normA) if (normB.has(w) && w.length > 2) sharedConcept = true;

  // Same underlying concept, and exactly one side carries a negation cue —
  // that's the "when authenticated" vs "when not authenticated" shape.
  return !(sharedConcept && hasNegationCueA !== hasNegationCueB);
}

function modalitiesCanCollide(a: AtomicRule, b: AtomicRule): boolean {
  if (a.modality !== b.modality) return true; // OBLIGATION/PROHIBITION/PERMISSION crosses always worth a look
  return false; // same modality only passes via the structural graph edge, handled separately
}

export function generateCandidates(
  rules: AtomicRule[],
  edges: RuleGraphEdge[]
): Candidate[] {
  const byId = new Map(rules.map((r) => [r.id, r]));
  const reasonsByPair = new Map<string, Set<CandidateReason>>();

  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const addReason = (a: string, b: string, reason: CandidateReason) => {
    const key = pairKey(a, b);
    if (!reasonsByPair.has(key)) reasonsByPair.set(key, new Set());
    reasonsByPair.get(key)!.add(reason);
  };

  // 1. Structural overlap — straight from the Stage 1D graph.
  for (const edge of edges) {
    addReason(edge.a, edge.b, "structural_overlap");
  }

  // 2. Semantic similarity — token-overlap retrieval across all pairs not
  // already connected structurally. O(n^2) but n is bounded (a few hundred
  // rules for a large prompt), so this stays fast without an index.
  const tokenCache = new Map<string, Set<string>>();
  for (const r of rules) tokenCache.set(r.id, actionTokens(r));

  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i]!;
      const b = rules[j]!;
      if (a.id === b.id) continue;
      const sim = jaccard(tokenCache.get(a.id)!, tokenCache.get(b.id)!);
      if (sim >= config.similarityThreshold) {
        addReason(a.id, b.id, "semantic_similarity");
      }
    }
  }

  // 3 + 4. Modality contrast and trigger co-occurrence run as filters over
  // whatever structural/semantic candidates survived — they never add new
  // pairs, only remove ones that can't actually conflict.
  const candidates: Candidate[] = [];
  for (const [key, reasons] of reasonsByPair) {
    const [aId, bId] = key.split("|") as [string, string];
    const a = byId.get(aId);
    const b = byId.get(bId);
    if (!a || !b) continue;

    const collide = modalitiesCanCollide(a, b);
    const sameActionSameModality =
      a.canonicalAction === b.canonicalAction && a.modality === b.modality;
    if (!collide && !sameActionSameModality) continue;

    if (!triggersCanCooccur(a.condition, b.condition)) continue;

    if (collide) reasons.add("modality_contrast");
    reasons.add("trigger_cooccurrence");

    const sim = jaccard(tokenCache.get(a.id)!, tokenCache.get(b.id)!);
    candidates.push({
      id: `c_${nanoid(8)}`,
      ruleA: a.id,
      ruleB: b.id,
      reasons: [...reasons],
      similarity: Math.max(sim, sameActionSameModality ? 1 : 0),
    });
  }

  // Rank by similarity + reason count, cap volume before the expensive stages.
  candidates.sort(
    (x, y) => y.similarity + y.reasons.length - (x.similarity + x.reasons.length)
  );
  return candidates.slice(0, config.maxCandidatesPerRun);
}
