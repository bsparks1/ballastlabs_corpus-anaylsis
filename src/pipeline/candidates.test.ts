import { test } from "node:test";
import assert from "node:assert/strict";
import { triggersCanCooccur, generateCandidates } from "./candidates.js";
import { buildRuleGraph } from "./graph.js";
import { goldenSet } from "../eval/goldenset/index.js";
import { canonicalizeActions } from "./canonicalize.js";
import type { AtomicRule } from "../types.js";

test("triggersCanCooccur: unconditional rules always co-occur", () => {
  assert.equal(triggersCanCooccur(null, null), true);
  assert.equal(triggersCanCooccur("when X", null), true);
});

test("triggersCanCooccur: negated shared concept is mutually exclusive", () => {
  assert.equal(
    triggersCanCooccur("the user is an enterprise customer", "the user is not an enterprise customer"),
    false
  );
});

test("triggersCanCooccur: unrelated conditions default to co-occurring", () => {
  assert.equal(
    triggersCanCooccur("the user asks for code", "the user is on a mobile device"),
    true
  );
});

test("generateCandidates surfaces every expected conflict pair across the golden set", () => {
  for (const fixture of goldenSet) {
    const rules: AtomicRule[] = fixture.rules.map((r) => ({ ...r, span: { ...r.span } }));
    canonicalizeActions(rules);
    const edges = buildRuleGraph(rules);
    const candidates = generateCandidates(rules, edges);
    const pairs = new Set(candidates.map((c) => [c.ruleA, c.ruleB].sort().join("|")));

    for (const [a, b] of fixture.expectedConflictPairs) {
      assert.ok(
        pairs.has([a, b].sort().join("|")),
        `${fixture.id}: expected candidate pair ${a}<->${b} to be generated`
      );
    }
    for (const [a, b] of fixture.expectedNonConflictPairs) {
      assert.ok(
        !pairs.has([a, b].sort().join("|")),
        `${fixture.id}: pair ${a}<->${b} should NOT be generated as a candidate`
      );
    }
  }
});
