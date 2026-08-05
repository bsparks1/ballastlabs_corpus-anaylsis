// Stage 3 — LLM-as-judge.
//
// Three passes per candidate:
//   primary          structured verdict, forced to state a concrete trigger scenario
//   self-consistency  N samples at temperature > 0, majority vote (Wang et al. sampling)
//   adversarial       a second prompt argues the opposite before anything's finalized

import { structuredCall } from "../llm/anthropic.js";
import { config } from "../config.js";
import type { AtomicRule, Candidate, ConflictType, JudgePass, JudgeVerdict } from "../types.js";

const JUDGE_SYSTEM = `You are a rigorous conflict auditor for AI agent system prompts. You are given \
two atomic rules extracted from the same prompt. Decide whether they \
genuinely contradict — meaning there's a realistic situation where \
following one rule requires breaking the other.

Do not flag rules that merely share a topic or vocabulary. Redundant rules \
that happen to say the same thing are not a conflict. A rule with a \
condition that never overlaps the other rule's condition is not a conflict. \
Be skeptical — most candidate pairs you see will NOT be real conflicts, \
because they already passed a filter designed to over-include, not under-include.

If (and only if) you find a genuine conflict, you must describe a concrete, \
realistic trigger scenario: a specific thing a user could say or do that \
would force the assistant to satisfy one rule at the expense of the other.`;

const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    isConflict: { type: "boolean" },
    conflictType: {
      type: "string",
      enum: ["direct", "scope_overlap", "priority_ambiguous", "redundant_not_conflicting", "no_conflict"],
    },
    triggerScenario: {
      type: "string",
      description: "A concrete situation where both rules would fire. Empty string if isConflict is false.",
    },
    severity: { type: "string", enum: ["blocker", "tension", "cosmetic"] },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    rationale: { type: "string" },
  },
  required: ["isConflict", "conflictType", "triggerScenario", "severity", "confidence", "rationale"],
} as const;

const ADVERSARIAL_SCHEMA = {
  type: "object",
  properties: {
    counterRationale: {
      type: "string",
      description: "The strongest honest argument that these two rules do NOT actually conflict.",
    },
    recommendation: { type: "string", enum: ["uphold", "dismiss"] },
  },
  required: ["counterRationale", "recommendation"],
} as const;

function ruleDescription(r: AtomicRule): string {
  const cond = r.condition ? ` WHEN ${r.condition}` : "";
  const exc = r.exception ? ` EXCEPT ${r.exception}` : "";
  return `[${r.id}] ${r.actor} ${r.modality} ${r.action} (${r.object})${cond}${exc}\n  source: "${r.span.text}" (${r.scope || "root"}, lines ${r.span.startLine}-${r.span.endLine})`;
}

async function primaryVerdict(
  candidateId: string,
  a: AtomicRule,
  b: AtomicRule,
  temperature: number
): Promise<JudgeVerdict> {
  const prompt = `Rule A:\n${ruleDescription(a)}\n\nRule B:\n${ruleDescription(b)}\n\nDo these genuinely conflict?`;
  const result = await structuredCall<Omit<JudgeVerdict, "candidateId">>({
    model: config.primaryModel,
    system: JUDGE_SYSTEM,
    prompt,
    schema: JUDGE_SCHEMA,
    toolName: "report_verdict",
    toolDescription: "Report whether the two rules genuinely conflict.",
    temperature,
    maxTokens: 700,
  });
  return { candidateId, ...result };
}

async function adversarialPass(
  a: AtomicRule,
  b: AtomicRule,
  majority: JudgeVerdict
): Promise<JudgePass["adversarial"]> {
  const prompt = `Rule A:\n${ruleDescription(a)}\n\nRule B:\n${ruleDescription(b)}\n\nA prior review concluded these conflict (${majority.conflictType}), with this scenario: "${majority.triggerScenario}"\n\nArgue the other side: is there a reading where these do NOT actually conflict — an implicit scope difference, a precedence rule elsewhere, an exception that reconciles them? Give your honest strongest counter-argument, then recommend uphold or dismiss.`;

  const result = await structuredCall<{
    counterRationale: string;
    recommendation: "uphold" | "dismiss";
  }>({
    model: config.primaryModel,
    system:
      "You are a skeptical devil's-advocate reviewer. Your job is to find the best honest reason a flagged conflict might be wrong, not to rubber-stamp it.",
    prompt,
    schema: ADVERSARIAL_SCHEMA,
    toolName: "report_counter",
    toolDescription: "Report the strongest counter-argument and a recommendation.",
    temperature: 0.4,
    maxTokens: 500,
  });

  return {
    arguedAgainst: true,
    counterRationale: result.counterRationale,
    talkedDown: result.recommendation === "dismiss",
  };
}

function majorityOf(samples: JudgeVerdict[]): { majority: JudgeVerdict; agreementRate: number } {
  const conflictCount = samples.filter((s) => s.isConflict).length;
  const majorityIsConflict = conflictCount * 2 >= samples.length;
  const agreeing = samples.filter((s) => s.isConflict === majorityIsConflict);
  const agreementRate = agreeing.length / samples.length;
  // Representative sample: highest-confidence among the agreeing group.
  const majority = [...agreeing].sort((x, y) => y.confidence - x.confidence)[0]!;
  return { majority, agreementRate };
}

export async function judgeCandidate(
  candidate: Candidate,
  ruleA: AtomicRule,
  ruleB: AtomicRule
): Promise<JudgePass> {
  const sampleCount = Math.max(1, config.judgeSamples);
  const samples = await Promise.all(
    Array.from({ length: sampleCount }, (_, i) =>
      primaryVerdict(candidate.id, ruleA, ruleB, sampleCount === 1 ? 0 : 0.8)
    )
  );

  const { majority, agreementRate } = majorityOf(samples);

  let adversarial: JudgePass["adversarial"] = {
    arguedAgainst: false,
    counterRationale: "",
    talkedDown: false,
  };
  if (majority.isConflict) {
    adversarial = await adversarialPass(ruleA, ruleB, majority);
  }

  return {
    candidateId: candidate.id,
    samples,
    agreementRate,
    majority,
    adversarial,
  };
}
