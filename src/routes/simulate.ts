import { Router } from "express";
import { startSimulation, continueSimulation } from "../simulation/sandbox.js";
import { store } from "../store.js";

export const simulateRouter = Router();

// Starts a live simulation seeded from a finding's trigger scenario, run
// against the exact system prompt the pipeline analyzed.
simulateRouter.post("/simulate/start", async (req, res) => {
  const findingId = req.body?.findingId;
  if (typeof findingId !== "string") {
    res.status(400).json({ error: "Provide { findingId }." });
    return;
  }

  const found = store.findFinding(findingId);
  if (!found) {
    res.status(404).json({ error: "Unknown finding id." });
    return;
  }

  try {
    const session = await startSimulation(found.finding, found.run.sourceText);
    store.saveSession(session);
    res.status(201).json(session);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

simulateRouter.get("/simulate/:sessionId", (req, res) => {
  const session = store.getSession(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session id." });
    return;
  }
  res.json(session);
});

// Lets the user keep steering the conversation manually, to see for
// themselves how the contradiction plays out beyond the seeded first turn.
simulateRouter.post("/simulate/:sessionId/turn", async (req, res) => {
  const session = store.getSession(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session id." });
    return;
  }
  const message = req.body?.message;
  if (typeof message !== "string" || message.trim().length === 0) {
    res.status(400).json({ error: "Provide { message }." });
    return;
  }

  try {
    const turn = await continueSimulation(session, message);
    store.saveSession(session);
    res.status(201).json({ turn, session });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
