// Stage 1B — Atomic rule extraction.
//
// Decomposes each clause into {actor, modality, action, object, condition,
// scope, exception}. Modality is normalized to the three deontic tags so
// "must", "shall", "always", "is required to" all collapse to one type
// instead of remaining three different strings that a keyword match would
// treat as unrelated.

import { nanoid } from "nanoid";
import { structuredCall } from "../llm/anthropic.js";
import { config } from "../config.js";
import type { AtomicRule, Modality } from "../types.js";
import type { Clause } from "./ingest.js";

const EXTRACTION_SYSTEM = `You are a deontic rule extractor. You read a chunk of an AI agent's system \
prompt and pull out every atomic instruction as a structured rule: who it \
binds (actor), its modality (OBLIGATION / PROHIBITION / PERMISSION), the \
action, the object of that action, and any condition or exception that \
scopes it.

Rules:
- One clause can yield zero rules (headings, prose transitions, examples with no directive), one rule, or several (a clause listing multiple obligations).
- modality is exactly one of OBLIGATION ("must", "always", "shall", "is required to", "will"), PROHIBITION ("must not", "never", "do not", "cannot"), or PERMISSION ("may", "can", "is allowed to", "optionally").
- action is a short verb phrase, e.g. "delete a file", "ask for confirmation". object is what the action targets, e.g. "the file", "the user".
- canonicalAction is a snake_case normalization of the action so paraphrases collapse to the same id — "delete the file" and "remove the file" should both produce something like "delete_file". Be consistent across the whole batch: reuse the same canonicalAction whenever two clauses describe the same underlying action, even with different wording.
- condition is the trigger that scopes the rule (e.g. "when the user is unauthenticated"), or null if the rule is unconditional.
- exception is a stated carve-out (e.g. "unless explicitly authorized"), or null.
- actor is almost always "assistant" unless the clause is clearly binding someone else ("user", "tool").
Extract only what the text actually states — do not infer rules that aren't there.`;

interface ExtractedRule {
  clauseIndex: number;
  actor: string;
  modality: Modality;
  action: string;
  canonicalAction: string;
  object: string;
  condition: string | null;
  exception: string | null;
}

interface ExtractionResult {
  rules: ExtractedRule[];
}

const EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    rules: {
      type: "array",
      items: {
        type: "object",
        properties: {
          clauseIndex: { type: "integer" },
          actor: { type: "string" },
          modality: {
            type: "string",
            enum: ["OBLIGATION", "PROHIBITION", "PERMISSION"],
          },
          action: { type: "string" },
          canonicalAction: { type: "string" },
          object: { type: "string" },
          condition: { type: ["string", "null"] },
          exception: { type: ["string", "null"] },
        },
        required: [
          "clauseIndex",
          "actor",
          "modality",
          "action",
          "canonicalAction",
          "object",
          "condition",
          "exception",
        ],
      },
    },
  },
  required: ["rules"],
} as const;

const BATCH_SIZE = 12;

export async function extractRules(clauses: Clause[]): Promise<AtomicRule[]> {
  const batches: Clause[][] = [];
  for (let i = 0; i < clauses.length; i += BATCH_SIZE) {
    batches.push(clauses.slice(i, i + BATCH_SIZE));
  }

  const allRules: AtomicRule[] = [];
  for (const batch of batches) {
    const prompt = batch
      .map(
        (c, i) =>
          `[${i}] (${c.span.headingPath || "root"})\n${c.text}`
      )
      .join("\n\n---\n\n");

    const result = await structuredCall<ExtractionResult>({
      model: config.primaryModel,
      system: EXTRACTION_SYSTEM,
      prompt: `Extract atomic rules from these clauses:\n\n${prompt}`,
      schema: EXTRACTION_SCHEMA,
      toolName: "extract_rules",
      toolDescription: "Report every atomic rule found in the given clauses.",
      maxTokens: 4096,
    });

    for (const r of result.rules) {
      const clause = batch[r.clauseIndex];
      if (!clause) continue; // defensive: ignore out-of-range indices
      allRules.push({
        id: `r_${nanoid(8)}`,
        actor: r.actor,
        modality: r.modality,
        action: r.action,
        canonicalAction: r.canonicalAction,
        object: r.object,
        condition: r.condition,
        scope: clause.span.headingPath,
        exception: r.exception,
        span: clause.span,
      });
    }
  }

  return allRules;
}
