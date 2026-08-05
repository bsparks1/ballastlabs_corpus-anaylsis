import { Router } from "express";
import { nanoid } from "nanoid";
import { runPipeline } from "../pipeline/runPipeline.js";
import { store } from "../store.js";

export const analyzeRouter = Router();

// Kicks off a run in the background and returns immediately — analysis
// over a real prompt makes many sequential model calls (Stage 3 alone is
// judgeSamples calls per candidate) and can take a while.
analyzeRouter.post("/analyze", (req, res) => {
  const text = req.body?.text;
  if (typeof text !== "string" || text.trim().length === 0) {
    res.status(400).json({ error: "Provide { text } — the prompt to analyze." });
    return;
  }

  const runId = `run_${nanoid(10)}`;
  store.createRun(runId);

  runPipeline(text, (p) => store.appendProgress(runId, p))
    .then((run) => {
      // Preserve the id we already handed to the client.
      run.id = runId;
      store.completeRun(runId, run);
    })
    .catch((err) => {
      store.failRun(runId, err instanceof Error ? err.message : String(err));
    });

  res.status(202).json({ runId });
});

analyzeRouter.get("/analyze/:runId", (req, res) => {
  const record = store.getRun(req.params.runId);
  if (!record) {
    res.status(404).json({ error: "Unknown run id." });
    return;
  }
  res.json(record);
});
