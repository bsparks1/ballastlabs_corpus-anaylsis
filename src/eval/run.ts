// Stage 6 — Eval harness.
//
// Default mode runs fully offline (no ANTHROPIC_API_KEY needed): it feeds
// each golden fixture's pre-labeled rules straight into Stage 1C + Stage 2
// (canonicalization + candidate generation) and checks that known conflicts
// survive as candidates while known non-conflicts — the regression fixtures
// for the retired keyword-overlap heuristic — do not. This is the number
// that should move, release over release, as Stage 2 improves.
//
// `--live` additionally runs the full pipeline (Stages 0-5, real API calls)
// against each fixture's reconstructed prompt text and prints the findings
// for manual comparison — useful for eyeballing judge/verifier behavior,
// but not auto-graded, since a live extraction pass assigns its own rule
// ids and can't be diffed against fixture ids automatically.

import { goldenSet } from "./goldenset/index.js";
import { canonicalizeActions } from "../pipeline/canonicalize.js";
import { buildRuleGraph } from "../pipeline/graph.js";
import { generateCandidates } from "../pipeline/candidates.js";
import { runPipeline } from "../pipeline/runPipeline.js";
import type { AtomicRule } from "../types.js";

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function runOffline() {
  let tp = 0;
  let fn = 0;
  let fp = 0;

  console.log(`Ballast Labs — Stage 2 regression suite (offline, ${goldenSet.length} fixtures)\n`);

  for (const fixture of goldenSet) {
    // Clone rules so canonicalization in one fixture can't leak into another.
    const rules: AtomicRule[] = fixture.rules.map((r) => ({ ...r, span: { ...r.span } }));
    canonicalizeActions(rules);
    const edges = buildRuleGraph(rules);
    const candidates = generateCandidates(rules, edges);
    const candidatePairs = new Set(candidates.map((c) => pairKey(c.ruleA, c.ruleB)));

    const missed: string[] = [];
    const wronglyIncluded: string[] = [];

    for (const [a, b] of fixture.expectedConflictPairs) {
      if (candidatePairs.has(pairKey(a, b))) tp++;
      else {
        fn++;
        missed.push(`${a} <-> ${b}`);
      }
    }
    for (const [a, b] of fixture.expectedNonConflictPairs) {
      if (candidatePairs.has(pairKey(a, b))) {
        fp++;
        wronglyIncluded.push(`${a} <-> ${b}`);
      }
    }

    const ok = missed.length === 0 && wronglyIncluded.length === 0;
    console.log(`${ok ? "PASS" : "FAIL"}  ${fixture.id}`);
    console.log(`      ${fixture.description}`);
    if (missed.length) console.log(`      missed expected conflict:      ${missed.join(", ")}`);
    if (wronglyIncluded.length) console.log(`      wrongly surfaced as candidate: ${wronglyIncluded.join(", ")}`);
    console.log();
  }

  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  console.log("── Stage 2 candidate generation ──");
  console.log(`  precision: ${precision.toFixed(2)}  (${tp} correct / ${tp + fp} surfaced)`);
  console.log(`  recall:    ${recall.toFixed(2)}  (${tp} correct / ${tp + fn} expected)`);
  console.log(`  f1:        ${f1.toFixed(2)}`);

  if (fp > 0) {
    console.log(
      `\n${fp} known-non-conflict pair(s) leaked through as candidates — this is the exact failure mode that sank keyword overlap. Fix before shipping.`
    );
    process.exitCode = 1;
  }
}

async function runLive() {
  console.log(`Ballast Labs — full pipeline eval (live, ${goldenSet.length} fixtures)\n`);
  console.log("Requires ANTHROPIC_API_KEY. Findings are printed for manual review, not auto-graded.\n");

  for (const fixture of goldenSet) {
    const promptText = fixture.rules
      .map((r) => `## ${r.scope || "General"}\n\n- ${r.span.text}`)
      .join("\n\n");

    console.log(`\n=== ${fixture.id} ===`);
    console.log(fixture.description);
    const run = await runPipeline(promptText, (p) => {
      process.stdout.write(`  [${p.stage}] ${p.detail ?? ""}\n`);
    });
    console.log(`  funnel: ${JSON.stringify(run.funnel)}`);
    for (const f of run.findings) {
      console.log(
        `  FINDING (${f.severity}, conf ${f.confidence}): "${f.ruleA.action}" vs "${f.ruleB.action}" — ${f.conflictType}`
      );
      console.log(`    trigger: ${f.triggerScenario}`);
    }
    console.log(`  expected conflicts: ${fixture.expectedConflictPairs.length}, expected clean: ${fixture.expectedNonConflictPairs.length}`);
  }
}

const isLive = process.argv.includes("--live");
if (isLive) {
  runLive().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
} else {
  runOffline();
}
