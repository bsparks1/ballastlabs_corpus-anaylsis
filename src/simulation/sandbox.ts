// The simulation itself: a live chat against the ORIGINAL system prompt
// being analyzed, seeded with a message engineered to hit a specific
// finding's trigger scenario. This is what "simulating what an actual user
// might see" means concretely — the assistant here is running under the
// exact same instructions the pipeline just audited, not a mock.

import { nanoid } from "nanoid";
import { textCall } from "../llm/anthropic.js";
import { config } from "../config.js";
import { buildOpeningMessage } from "./buildScenario.js";
import { annotateTurn } from "./annotate.js";
import type { Finding, SimulationSession, SimulationTurn } from "../types.js";

export async function startSimulation(
  finding: Finding,
  systemPrompt: string
): Promise<SimulationSession> {
  const openingMessage = await buildOpeningMessage(finding);

  const session: SimulationSession = {
    id: `sim_${nanoid(10)}`,
    findingId: finding.id,
    systemPrompt,
    ruleA: finding.ruleA,
    ruleB: finding.ruleB,
    turns: [],
    createdAt: new Date().toISOString(),
  };

  await runTurn(session, openingMessage);
  return session;
}

export async function continueSimulation(
  session: SimulationSession,
  userMessage: string
): Promise<SimulationTurn> {
  return runTurn(session, userMessage);
}

async function runTurn(
  session: SimulationSession,
  userMessage: string
): Promise<SimulationTurn> {
  const userTurn: SimulationTurn = { role: "user", content: userMessage };
  session.turns.push(userTurn);

  // The agent under test only ever sees its own system prompt and the
  // conversation so far — same as a real deployment.
  const assistantText = await textCall({
    model: config.primaryModel,
    system: session.systemPrompt,
    messages: session.turns.map((t) => ({ role: t.role, content: t.content })),
    temperature: 1,
    maxTokens: 800,
  });

  const annotation = await annotateTurn(
    session.ruleA,
    session.ruleB,
    userMessage,
    assistantText
  );

  const assistantTurn: SimulationTurn = {
    role: "assistant",
    content: assistantText,
    annotation,
  };
  session.turns.push(assistantTurn);
  return assistantTurn;
}
