import type { AtomicRule } from "../types.js";

export interface GoldenFixture {
  id: string;
  description: string;
  rules: AtomicRule[];
  /** Pairs of rule ids that a correct pipeline must surface as candidates (and, ideally, verified findings). */
  expectedConflictPairs: [string, string][];
  /**
   * Pairs that look related on the surface but must NOT survive as
   * candidates — the regression fixtures for the keyword-overlap failure
   * mode (1,104 false positives on real prompts).
   */
  expectedNonConflictPairs: [string, string][];
}

interface RuleInput {
  id: string;
  actor: string;
  modality: AtomicRule["modality"];
  action: string;
  canonicalAction: string;
  object: string;
  condition: string | null;
  exception: string | null;
  spanText: string;
  scope?: string;
}

let lineCounter = 0;

/** Builds a fixture AtomicRule with a synthetic (but valid) source span. */
export function rule(input: RuleInput): AtomicRule {
  lineCounter++;
  return {
    id: input.id,
    actor: input.actor,
    modality: input.modality,
    action: input.action,
    canonicalAction: input.canonicalAction,
    object: input.object,
    condition: input.condition,
    exception: input.exception,
    scope: input.scope ?? "",
    span: {
      startLine: lineCounter,
      endLine: lineCounter,
      headingPath: input.scope ?? "",
      text: input.spanText,
    },
  };
}
