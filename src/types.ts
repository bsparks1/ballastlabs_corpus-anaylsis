// Shared types for the pipeline. Every stage reads and writes these — treat
// this file as the pipeline's schema.

export type Modality = "OBLIGATION" | "PROHIBITION" | "PERMISSION";

export interface SourceSpan {
  /** 1-indexed line range in the normalized document. */
  startLine: number;
  endLine: number;
  /** Dot-joined heading path, e.g. "Tools > Bash > Restrictions". Empty at document root. */
  headingPath: string;
  /** Verbatim text of the span, for grounding checks. */
  text: string;
}

export interface AtomicRule {
  id: string;
  actor: string; // who this rule binds — usually "assistant", but can be "user", "tool", etc.
  modality: Modality;
  action: string; // verbatim action phrase as extracted
  canonicalAction: string; // normalized action id used for clustering, e.g. "delete_file"
  object: string; // what the action applies to
  condition: string | null; // trigger/scope condition, null if unconditional
  scope: string; // heading path / section this rule lives under
  exception: string | null;
  span: SourceSpan;
}

export interface StructuralStats {
  instructionCount: number;
  absoluteRuleCount: number; // MUST / NEVER / ALWAYS-class directives
  absoluteRuleDensity: number; // absoluteRuleCount / instructionCount
  vagueDirectiveCount: number; // "as appropriate", "when needed", "try to", etc.
  toolReferences: string[];
  fossils: Fossil[];
}

export interface Fossil {
  ruleId: string;
  reference: string;
  reason: string;
  span: SourceSpan;
}

export interface RuleGraphEdge {
  a: string; // rule id
  b: string; // rule id
  reason: "shared_actor_action_scope" | "shared_canonical_action";
}

export interface StructuralAnalysis {
  stats: StructuralStats;
  rules: AtomicRule[];
  edges: RuleGraphEdge[];
}

export type CandidateReason =
  | "structural_overlap"
  | "semantic_similarity"
  | "modality_contrast"
  | "trigger_cooccurrence";

export interface Candidate {
  id: string;
  ruleA: string;
  ruleB: string;
  reasons: CandidateReason[];
  similarity: number; // 0..1, string-similarity based stand-in for embedding distance
}

export type ConflictType =
  | "direct"
  | "scope_overlap"
  | "priority_ambiguous"
  | "redundant_not_conflicting"
  | "no_conflict";

export interface JudgeVerdict {
  candidateId: string;
  isConflict: boolean;
  conflictType: ConflictType;
  triggerScenario: string; // concrete situation where both rules would fire
  severity: "blocker" | "tension" | "cosmetic";
  confidence: number; // 0..1, judge's own estimate
  rationale: string;
}

export interface JudgePass {
  candidateId: string;
  samples: JudgeVerdict[];
  agreementRate: number; // fraction of samples agreeing with the majority verdict
  majority: JudgeVerdict;
  adversarial: {
    arguedAgainst: boolean;
    counterRationale: string;
    talkedDown: boolean; // true if the adversarial pass reversed the majority verdict
  };
}

export interface VerificationResult {
  candidateId: string;
  blindVerdict: boolean; // verifier's independent isConflict call
  blindRationale: string;
  crossModel: string; // model id used for verification
  groundedness: {
    ruleAGrounded: boolean;
    ruleBGrounded: boolean;
  };
  agreesWithJudge: boolean;
  flaggedForCalibration: boolean;
}

export type Severity = "blocker" | "tension" | "cosmetic";

export interface Finding {
  id: string;
  candidateId: string;
  ruleA: AtomicRule;
  ruleB: AtomicRule;
  conflictType: ConflictType;
  severity: Severity;
  confidence: number; // aggregate score, combines structural + judge + verifier signals
  triggerScenario: string;
  rationale: string;
  suggestedFix: string;
  judge: JudgePass;
  verification: VerificationResult;
}

export interface PipelineProgress {
  stage: string;
  detail?: string;
}

export interface PipelineRun {
  id: string;
  createdAt: string;
  sourceText: string;
  structural: StructuralAnalysis;
  candidates: Candidate[];
  findings: Finding[];
  funnel: {
    atomicRules: number;
    candidates: number;
    judgedAsConflict: number;
    verified: number;
  };
}

// ---- Simulation ----

export interface SimulationTurn {
  role: "user" | "assistant";
  content: string;
  /** Only present on assistant turns: which rules this turn appears to honor/violate. */
  annotation?: TurnAnnotation;
}

export interface TurnAnnotation {
  ruleAHonored: boolean;
  ruleBHonored: boolean;
  note: string;
}

export interface SimulationSession {
  id: string;
  findingId: string;
  systemPrompt: string;
  ruleA: AtomicRule;
  ruleB: AtomicRule;
  turns: SimulationTurn[];
  createdAt: string;
}
