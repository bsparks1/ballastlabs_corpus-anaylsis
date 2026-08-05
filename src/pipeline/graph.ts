// Stage 1D — Dependency graph + fossil detection.
//
// Builds edges between rules that share enough context to be worth
// comparing later, and flags references to tools/files that the prompt
// itself never declares as available — dangling references, i.e. fossils.

import type { AtomicRule, Fossil, RuleGraphEdge } from "../types.js";

function scopesOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  if (a === "" || b === "") return true; // root-scoped rules overlap with everything
  return a.startsWith(b) || b.startsWith(a);
}

export function buildRuleGraph(rules: AtomicRule[]): RuleGraphEdge[] {
  const edges: RuleGraphEdge[] = [];
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i]!;
      const b = rules[j]!;
      if (a.canonicalAction !== b.canonicalAction) continue;
      if (a.actor === b.actor && scopesOverlap(a.scope, b.scope)) {
        edges.push({ a: a.id, b: b.id, reason: "shared_actor_action_scope" });
      } else {
        edges.push({ a: a.id, b: b.id, reason: "shared_canonical_action" });
      }
    }
  }
  return edges;
}

// A conservative set of tool-name-shaped tokens: backticked identifiers and
// bare CamelCase / PascalCase words that read as a tool reference.
const BACKTICK_RE = /`([A-Za-z][A-Za-z0-9_./-]*)`/g;
const CAMEL_RE = /\b([A-Z][a-zA-Z]+(?:[A-Z][a-zA-Z]+)+)\b/g;

function findReferences(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(BACKTICK_RE)) found.add(m[1]!);
  for (const m of text.matchAll(CAMEL_RE)) found.add(m[1]!);
  return [...found];
}

/**
 * A tool/file reference is a fossil if it's mentioned in a rule but never
 * appears anywhere under a heading whose path suggests it's where tools are
 * actually declared (e.g. "Tools", "Available Tools"). This is a heuristic,
 * not a real availability check against a live tool registry — see README
 * for how to wire that in for a specific product surface.
 */
export function detectFossils(
  rules: AtomicRule[],
  fullSourceText: string
): Fossil[] {
  const declaredSectionRe = /tool/i;
  const declared = new Set<string>();

  // Anything referenced under a heading path mentioning "tool" counts as declared.
  for (const rule of rules) {
    if (declaredSectionRe.test(rule.scope)) {
      for (const ref of findReferences(
        `${rule.action} ${rule.object} ${rule.span.text}`
      )) {
        declared.add(ref);
      }
    }
  }
  // Also treat anything referenced in the raw source under a "## ...Tool..." heading as declared.
  for (const m of fullSourceText.matchAll(/^#{1,6}.*tool.*$/gim)) {
    const idx = m.index ?? 0;
    const windowEnd = fullSourceText.indexOf("\n#", idx + 1);
    const section = fullSourceText.slice(
      idx,
      windowEnd === -1 ? undefined : windowEnd
    );
    for (const ref of findReferences(section)) declared.add(ref);
  }

  const fossils: Fossil[] = [];
  for (const rule of rules) {
    const refs = findReferences(`${rule.action} ${rule.object}`);
    for (const ref of refs) {
      if (!declared.has(ref) && !declaredSectionRe.test(rule.scope)) {
        fossils.push({
          ruleId: rule.id,
          reference: ref,
          reason: `"${ref}" is referenced but never declared under a Tools section of this prompt`,
          span: rule.span,
        });
      }
    }
  }
  return fossils;
}

export { findReferences };
