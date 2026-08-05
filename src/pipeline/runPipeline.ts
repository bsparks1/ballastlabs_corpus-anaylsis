import { nanoid } from "nanoid";
import type { AtomicRule, Finding, PipelineProgress, PipelineRun } from "../types.js";
import { runStructuralAnalysis } from "./structural.js";
import { generateCandidates } from "./candidates.js";
import { judgeCandidate } from "./judge.js";
import { verifyFinding } from "./verify.js";
import { buildFinding } from "./aggregate.js";

export type { PipelineProgress };

export async function runPipeline(
  sourceText: string,
  onProgress?: (p: PipelineProgress) => void
): Promise<PipelineRun> {
  const emit = (stage: string, detail?: string) => onProgress?.({ stage, detail });

  emit("ingest+structural", "Parsing prompt and extracting atomic rules");
  const structural = await runStructuralAnalysis(sourceText);

  emit("candidates", `Generating candidate pairs from ${structural.rules.length} rules`);
  const candidates = generateCandidates(structural.rules, structural.edges);

  const byId = new Map<string, AtomicRule>(structural.rules.map((r) => [r.id, r]));

  emit("judge+verify", `Judging and verifying ${candidates.length} candidates`);
  const findings: Finding[] = [];
  let judgedAsConflict = 0;

  // Sequential to keep this readable and stay well under rate limits; swap
  // for a bounded concurrency pool if you need this fast over large prompts.
  for (const candidate of candidates) {
    const ruleA = byId.get(candidate.ruleA);
    const ruleB = byId.get(candidate.ruleB);
    if (!ruleA || !ruleB) continue;

    const judge = await judgeCandidate(candidate, ruleA, ruleB);
    if (judge.majority.isConflict && !judge.adversarial.talkedDown) {
      judgedAsConflict++;
    }

    const verification = await verifyFinding(judge, ruleA, ruleB);
    const finding = buildFinding(candidate, ruleA, ruleB, judge, verification);
    if (finding) findings.push(finding);

    emit("judge+verify", `${findings.length} verified so far (${candidates.indexOf(candidate) + 1}/${candidates.length} candidates checked)`);
  }

  emit("done");

  return {
    id: `run_${nanoid(10)}`,
    createdAt: new Date().toISOString(),
    sourceText,
    structural,
    candidates,
    findings,
    funnel: {
      atomicRules: structural.rules.length,
      candidates: candidates.length,
      judgedAsConflict,
      verified: findings.length,
    },
  };
}
