# Ballast Labs — Conflict Detection Pipeline

Finds contradictions in AI agent system prompts, then lets you watch a real
contradiction play out: pick a finding and it seeds a live chat, run under
the exact prompt you just analyzed, so you can see what an actual user
would trigger — not just read a description of it.

This implements the pipeline described in `docs/design.md`-equivalent
discussions as an actual running app: Stages 0–5 (ingest → structural
analysis → candidate generation → LLM-as-judge → independent verification →
aggregation) plus Stage 6 (an eval harness that runs without an API key)
and the simulation sandbox.

## Setup

```bash
npm install
cp .env.example .env   # then fill in ANTHROPIC_API_KEY
npm run dev
```

Open `http://localhost:8787`, paste a prompt (or click "load a sample
prompt with a known conflict"), and run analysis.

## What's actually implemented

| Stage | File(s) | What it does |
|---|---|---|
| 0 — Ingest | `src/pipeline/ingest.ts` | Parses markdown into clauses with line ranges + heading paths |
| 1A — Lexical | `src/pipeline/structural.ts` | Deterministic counts: absolute-rule density, vague directives, tool references |
| 1B — Extraction | `src/pipeline/extractRules.ts` | LLM call (structured, forced tool-use) decomposing clauses into `{actor, modality, action, object, condition, exception}` |
| 1C — Canonicalization | `src/pipeline/canonicalize.ts` | Cross-batch clustering of paraphrased actions via token-similarity union-find |
| 1D — Graph + fossils | `src/pipeline/graph.ts` | Rule-overlap edges; flags tool/file references never declared in a Tools section |
| 2 — Candidates | `src/pipeline/candidates.ts` | Structural + semantic-similarity retrieval, filtered by modality contrast and trigger co-occurrence |
| 3 — Judge | `src/pipeline/judge.ts` | Primary structured verdict, self-consistency (N samples, majority vote), adversarial devil's-advocate pass |
| 4 — Verification | `src/pipeline/verify.ts` | Blind re-grading, cross-model (different checkpoint than the judge), deterministic groundedness check, calibration sampling |
| 5 — Aggregation | `src/pipeline/aggregate.ts` | Confidence scoring, modality-derived severity, suggested fixes |
| 6 — Eval harness | `src/eval/` | Golden-set regression suite — runs offline, no API key needed |
| Simulation | `src/simulation/` | Turns a finding into a live, steerable chat against the analyzed prompt, with per-turn rule-honored/violated annotation |

## Try it without an API key

The Stage 2 regression suite runs fully offline — it's the direct
descendant of "seed the golden set with the 1,104 keyword-overlap false
positives":

```bash
npm run eval
```

This feeds five labeled fixtures (`src/eval/goldenset/`) straight into
Stage 1C + Stage 2 and checks that known conflicts survive as candidates
while known non-conflicts (including a mutually-exclusive-trigger case and
an "unrelated but shares vocabulary" negative control — the exact shape
that sank keyword overlap) do not. Currently: **precision 1.00, recall
1.00** on the five seeded fixtures — the number to watch as real prompts
get added to the golden set.

`npm test` runs the unit tests for every deterministic stage (ingest,
canonicalization, candidate filters) — also no API key required.

`npm run eval -- --live` runs the *full* pipeline (real API calls) against
the same fixtures and prints findings for manual review. It's not
auto-graded — a live extraction pass assigns its own rule ids, so it can't
be diffed against the fixture's expected pairs automatically. Use it to
eyeball judge/verifier/simulation behavior end to end.

## The simulation, concretely

1. Run an analysis. Each verified finding has a judge-authored
   `triggerScenario` — a description of the situation that would force the
   conflict.
2. Click **Simulate this conflict**. `src/simulation/buildScenario.ts`
   converts that description into a literal opening message a user would
   actually type.
3. `src/simulation/sandbox.ts` sends that message to the model with the
   **original analyzed prompt as its system prompt** — the same instructions
   the pipeline just audited, not a mock or a summary of them.
4. `src/simulation/annotate.ts` grades the response against both rules —
   honored or violated, with a one-line reason — and the UI shows both
   verdicts next to the assistant's actual reply.
5. Keep typing in the box to steer the conversation further and watch how
   the conflict resolves (or doesn't) over more turns.

## Known simplifications (and where to upgrade them)

- **Semantic similarity is token-overlap, not embeddings.** `src/pipeline/textSimilarity.ts`
  uses Jaccard similarity over a small hand-maintained synonym table. It's
  dependency-light and works for the fixtures here, but a real embedding
  model (e.g. Voyage) will catch paraphrases this can't. Swap it inside
  `actionTokens()` / `textSimilarity()` — nothing downstream needs to change,
  `Candidate.similarity` just expects a 0–1 number.
- **Fossil detection is heuristic.** It checks whether a referenced tool
  name appears under a heading path containing "tool," not against a live
  tool registry. Fine for auditing a prompt in isolation; wire in a real
  tool manifest for a specific product surface.
- **Storage is in-memory** (`src/store.ts`). Runs and simulation sessions
  don't survive a restart. Every stored object is already plain JSON —
  swapping in a database is a matter of where `store.ts` writes, not a
  schema change.
- **Calibration sampling** (`src/pipeline/verify.ts`) flags findings for
  human review but doesn't yet do anything with the flag beyond marking it —
  there's no reviewer UI. The hook (`flaggedForCalibration`) is there for
  when the golden set needs to grow from production.

## Project layout

```
src/
  config.ts            env/model config (judge vs. verifier model, thresholds)
  types.ts              shared types — the pipeline's schema
  llm/anthropic.ts        thin client wrapper + structured-output (forced tool-use) helper
  pipeline/                Stages 0–5
  simulation/               the live sandbox
  routes/                   Express handlers
  eval/                      Stage 6 golden set + runner
public/                    static frontend (vanilla JS, no build step)
```
