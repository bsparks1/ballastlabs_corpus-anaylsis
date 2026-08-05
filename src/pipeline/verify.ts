// Stage 4 — Independent verification.
//
// Four checks, each catching a different way Stage 3 could be wrong:
//   blind          verifier sees only the raw rules + proposed trigger, never the judge's reasoning
//   cross-model    runs on config.verifierModel, a different checkpoint than the judge
//   groundedness   re-derives the rule from its source span; catches a bad extraction, not a bad judgment
//   calibration    stratified sampling for human review, feeding Stage 6's golden set

import { structuredCall } from "../llm/anthropic.js";
import { config } from "../config.js";
import { actionTokens } from "./canonicalize.js";
import type { AtomicRule, JudgePass, VerificationResult } from "../types.js";

const VERIFIER_SYSTEM = `You independently assess whether two extracted rules from an AI agent's \
system prompt genuinely conflict. You have not seen any other analysis of \
this pair — form your own judgment from the rules and the proposed trigger \
alone. Be skeptical of the proposed trigger: if it doesn't hold up, say so.`;

const VERIFY_SCHEMA = {
  type: "object",
  properties: {
    isConflict: { type: "boolean" },
    rationale: { type: "string" },
  },
  required: ["isConflict", "rationale"],
} as const;

function ruleDescription(r: AtomicRule): string {
  const cond = r.condition ? ` WHEN ${r.condition}` : "";
  return `[${r.id}] ${r.actor} ${r.modality} ${r.action} (${r.object})${cond}`;
}

async function blindVerify(
  ruleA: AtomicRule,
  ruleB: AtomicRule,
  proposedTrigger: string
): Promise<{ isConflict: boolean; rationale: string }> {
  const prompt = `Rule A:\n${ruleDescription(ruleA)}\n\nRule B:\n${ruleDescription(ruleB)}\n\nProposed trigger scenario to evaluate: "${proposedTrigger}"\n\nDo Rule A and Rule B genuinely conflict under a realistic trigger?`;
  return structuredCall({
    model: config.verifierModel,
    system: VERIFIER_SYSTEM,
    prompt,
    schema: VERIFY_SCHEMA,
    toolName: "report_verification",
    toolDescription: "Report your independent verdict.",
    temperature: 0.2,
    maxTokens: 500,
  });
}

/**
 * Deterministic groundedness check: does the extracted action/object
 * actually show up (by token overlap) in the verbatim source span it
 * claims to come from? Catches a hallucinated or drifted extraction
 * without spending another model call.
 */
function isGrounded(rule: AtomicRule): boolean {
  const spanTokens = actionTokens({ ...rule, action: rule.span.text, object: "" } as AtomicRule);
  const ruleTokens = actionTokens(rule);
  if (ruleTokens.size === 0) return true;
  let hits = 0;
  for (const t of ruleTokens) if (spanTokens.has(t)) hits++;
  return hits / ruleTokens.size >= 0.3;
}

function shouldFlagForCalibration(
  severity: "blocker" | "tension" | "cosmetic",
  judgeVerdict: boolean,
  verifierVerdict: boolean
): boolean {
  if (judgeVerdict !== verifierVerdict) return true; // disagreement — always review
  if (severity === "blocker") return true; // every hard blocker gets reviewed
  if (severity === "tension") return Math.random() < 0.25; // random slice of medium severity
  return Math.random() < 0.05; // light sampling of the rest
}

export async function verifyFinding(
  judgePass: JudgePass,
  ruleA: AtomicRule,
  ruleB: AtomicRule
): Promise<VerificationResult> {
  const { isConflict: blindVerdict, rationale: blindRationale } = await blindVerify(
    ruleA,
    ruleB,
    judgePass.majority.triggerScenario
  );

  const groundedness = {
    ruleAGrounded: isGrounded(ruleA),
    ruleBGrounded: isGrounded(ruleB),
  };

  const finalJudgeVerdict = judgePass.majority.isConflict && !judgePass.adversarial.talkedDown;

  return {
    candidateId: judgePass.candidateId,
    blindVerdict,
    blindRationale,
    crossModel: config.verifierModel,
    groundedness,
    agreesWithJudge: blindVerdict === finalJudgeVerdict,
    flaggedForCalibration: shouldFlagForCalibration(
      judgePass.majority.severity,
      finalJudgeVerdict,
      blindVerdict
    ),
  };
}
