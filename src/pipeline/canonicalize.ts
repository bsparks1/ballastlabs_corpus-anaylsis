// Stage 1C — Cross-batch action canonicalization.
//
// extractRules() asks the model to assign a consistent canonicalAction
// within one batch of clauses, but batches are independent calls — "delete
// the file" in batch 1 and "remove the file" in batch 2 can come back with
// different canonicalAction strings even though they're the same action.
// This pass clusters those labels together using text similarity (see
// textSimilarity.ts) so Stage 2 candidate generation can group on a single
// consistent id.

import type { AtomicRule } from "../types.js";
import { textSimilarity, tokenize } from "./textSimilarity.js";

const MERGE_THRESHOLD = 0.5;

class UnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    const p = this.parent.get(x)!;
    if (p === x) return x;
    const root = this.find(p);
    this.parent.set(x, root);
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/** Mutates rules in place, replacing canonicalAction with the merged cluster id. */
export function canonicalizeActions(rules: AtomicRule[]): AtomicRule[] {
  const labels = Array.from(new Set(rules.map((r) => r.canonicalAction)));

  // Representative text per label: action + object of every rule carrying it.
  const repText = new Map<string, string>();
  for (const label of labels) {
    const text = rules
      .filter((r) => r.canonicalAction === label)
      .map((r) => `${r.action} ${r.object}`)
      .join(" ");
    repText.set(label, text);
  }

  const uf = new UnionFind();
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i]!;
      const b = labels[j]!;
      // Exact label match after normalizing separators, or high text overlap.
      const normA = a.toLowerCase().replace(/[^a-z0-9]/g, "");
      const normB = b.toLowerCase().replace(/[^a-z0-9]/g, "");
      const sim = textSimilarity(repText.get(a) ?? a, repText.get(b) ?? b);
      if (normA === normB || sim >= MERGE_THRESHOLD) {
        uf.union(a, b);
      }
    }
  }

  // Deterministic cluster naming: shortest label in the cluster, tie-broken alphabetically.
  const clusterMembers = new Map<string, string[]>();
  for (const label of labels) {
    const root = uf.find(label);
    const arr = clusterMembers.get(root) ?? [];
    arr.push(label);
    clusterMembers.set(root, arr);
  }
  const rootToCanonical = new Map<string, string>();
  for (const [root, members] of clusterMembers) {
    const chosen = [...members].sort(
      (a, b) => a.length - b.length || a.localeCompare(b)
    )[0]!;
    rootToCanonical.set(root, chosen);
  }

  for (const rule of rules) {
    const root = uf.find(rule.canonicalAction);
    rule.canonicalAction = rootToCanonical.get(root) ?? rule.canonicalAction;
  }

  return rules;
}

/** Exposed for Stage 2's semantic-similarity candidate pass. */
export function actionTokens(rule: AtomicRule): Set<string> {
  return tokenize(`${rule.action} ${rule.object}`);
}
