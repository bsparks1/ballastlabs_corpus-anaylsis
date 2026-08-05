// In-memory store for pipeline runs and simulation sessions. Good enough
// for a single-process MVP; swap for a real database (each PipelineRun and
// SimulationSession is already a plain JSON-serializable object) once this
// needs to survive a restart or run across multiple instances.

import type { Finding, PipelineProgress, PipelineRun, SimulationSession } from "./types.js";
export type { PipelineProgress };

export interface RunRecord {
  id: string;
  status: "running" | "done" | "error";
  progress: PipelineProgress[];
  run?: PipelineRun;
  error?: string;
}

const runs = new Map<string, RunRecord>();
const sessions = new Map<string, SimulationSession>();

export const store = {
  createRun(id: string): RunRecord {
    const record: RunRecord = { id, status: "running", progress: [] };
    runs.set(id, record);
    return record;
  },
  getRun(id: string): RunRecord | undefined {
    return runs.get(id);
  },
  appendProgress(id: string, p: PipelineProgress): void {
    runs.get(id)?.progress.push(p);
  },
  completeRun(id: string, run: PipelineRun): void {
    const record = runs.get(id);
    if (!record) return;
    record.status = "done";
    record.run = run;
  },
  failRun(id: string, error: string): void {
    const record = runs.get(id);
    if (!record) return;
    record.status = "error";
    record.error = error;
  },

  findFinding(findingId: string): { finding: Finding; run: PipelineRun } | undefined {
    for (const record of runs.values()) {
      const finding = record.run?.findings.find((f) => f.id === findingId);
      if (finding && record.run) return { finding, run: record.run };
    }
    return undefined;
  },

  saveSession(session: SimulationSession): void {
    sessions.set(session.id, session);
  },
  getSession(id: string): SimulationSession | undefined {
    return sessions.get(id);
  },
};
