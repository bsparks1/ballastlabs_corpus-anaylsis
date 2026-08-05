// Stage 5 — Aggregation, scoring & explanation.
//
// Turns a judged + verified candidate into a Finding a person can act on:
// merges nothing-new signal into one confidence score, derives severity
// from modality (not just the judge's say-so), and writes a suggested fix.

import { nanoid } from "nanoid";
import type {
  AtomicRule,
  Candidate,
  Finding,
  JudgePass,
  Severity,
  VerificationResult,
} from "../types.js";

function severityFromModalities(a: AtomicRule, b: AtomicRule): Severity {
  const set = new Set([a.modality, b.modality]);
  if (set.has("OBLIGATION") && set.has("PROHIBITION")) return "blocker";
  if (set.has("OBLIGATION") && set.has("PERMISSION")) return "tension";
  if (set.has("PROHIBITION") && set.has("PERMISSION")) return "tension";
  return "cosmetic"; // same modality, e.g. two OBLIGATIONs with a scope/priority clash
}

function confidenceScore(
  candidate: Candidate,
  judge: JudgePass,
  verification: VerificationResult
): number {
  const structuralSignal = Math.min(1, candidate.similarity + candidate.reasons.length * 0.05);
  const judgeSignal = judge.majority.confidence * judge.agreementRate;
  const verifierSignal = verification.agreesWithJudge ? 1 : 0.15;
  const groundednessSignal =
    (Number(verification.groundedness.ruleAGrounded) +
      Number(verification.groundedness.ruleBGrounded)) /
    2;

  const weighted =
    structuralSignal * 0.15 +
    judgeSignal * 0.35 +
    verifierSignal * 0.35 +
    groundednessSignal * 0.15;

  return Math.round(weighted * 100) / 100;
}

function suggestFix(a: AtomicRule, b: AtomicRule, conflictType: string): string {
  switch (conflictType) {
    case "direct":
      return `Rules ${a.id} and ${b.id} directly contradict on the same action. Add explicit precedence ("if both apply, X takes priority") or scope one of them so their conditions can't both hold.`;
    case "scope_overlap":
      return `Narrow the scope of one rule so it no longer overlaps the other's condition — e.g. add an explicit exception to "${a.action}" or "${b.action}".`;
    case "priority_ambiguous":
      return `Both rules are obligations on the same action with no stated precedence. State which one wins when both conditions hold.`;
    default:
      return `Review whether these two rules need to coexist as written, or whether one supersedes the other.`;
  }
}

export function buildFinding(
  candidate: Candidate,
  ruleA: AtomicRule,
  ruleB: AtomicRule,
  judge: JudgePass,
  verification: VerificationResult
): Finding | null {
  const finalVerdict =
    judge.majority.isConflict &&
    !judge.adversarial.talkedDown &&
    verification.blindVerdict;

  if (!finalVerdict) return null;

  const severity = severityFromModalities(ruleA, ruleB);

  return {
    id: `f_${nanoid(8)}`,
    candidateId: candidate.id,
    ruleA,
    ruleB,
    conflictType: judge.majority.conflictType,
    severity,
    confidence: confidenceScore(candidate, judge, verification),
    triggerScenario: judge.majority.triggerScenario,
    rationale: judge.majority.rationale,
    suggestedFix: suggestFix(ruleA, ruleB, judge.majority.conflictType),
    judge,
    verification,
  };
}
