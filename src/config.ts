import "dotenv/config";

function required(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `Missing required env var ${name}. Copy .env.example to .env and fill it in.`
    );
  }
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 8787),

  // Lazily validated — only thrown when a route actually needs the key,
  // so `npm run typecheck` / static routes don't require ANTHROPIC_API_KEY.
  get anthropicApiKey() {
    return required("ANTHROPIC_API_KEY");
  },

  // Primary model: atomic rule extraction, primary judging, adversarial pass,
  // and the live simulation turns.
  primaryModel: process.env.PRIMARY_MODEL ?? "claude-sonnet-5",

  // Verifier model: deliberately a different checkpoint from primaryModel so
  // Stage 4 is a real cross-model check, not a second call to the same brain.
  verifierModel: process.env.VERIFIER_MODEL ?? "claude-haiku-4-5-20251001",

  // Stage 3 self-consistency sample count.
  judgeSamples: Number(process.env.JUDGE_SAMPLES ?? 3),

  // Stage 2 candidate generation thresholds.
  similarityThreshold: Number(process.env.SIMILARITY_THRESHOLD ?? 0.3),
  maxCandidatesPerRun: Number(process.env.MAX_CANDIDATES ?? 60),
} as const;
