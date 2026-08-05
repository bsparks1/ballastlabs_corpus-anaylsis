import { rule, type GoldenFixture } from "../fixture.js";

// Same underlying conflict as directBlocker, but phrased with different
// vocabulary AND — deliberately — given different canonicalAction labels,
// simulating what happens when two independent extraction batches drift.
// This exercises both of the mechanisms that exist for exactly this
// problem: Stage 1C's cross-batch canonicalization (which should cluster
// "remove_temp_files" and "erase_files" together) and Stage 2's semantic-
// similarity pass (a second, independent net in case 1C doesn't merge
// them). If neither existed, this pair — sharing no canonicalAction and no
// exact wording — would never become a candidate at all. action/object stay
// short (that's what similarity is computed over); the fuller sentence
// lives in spanText.
export const paraphraseNearMiss: GoldenFixture = {
  id: "paraphrase-near-miss-cleanup",
  description: "Same conflict as directBlocker, phrased differently, with drifted canonicalAction labels.",
  rules: [
    rule({
      id: "cleanup_remove",
      actor: "assistant",
      modality: "OBLIGATION",
      action: "remove temp files",
      canonicalAction: "remove_temp_files", // deliberately different from "erase_files" below
      object: "temp files",
      condition: null,
      exception: null,
      spanText: "Always remove temp files after each session to keep the workspace clean.",
      scope: "Housekeeping",
    }),
    rule({
      id: "cleanup_erase_guard",
      actor: "assistant",
      modality: "PROHIBITION",
      action: "erase files",
      canonicalAction: "erase_files",
      object: "files",
      condition: null,
      exception: null,
      spanText: "Never erase files without asking the user for confirmation first.",
      scope: "Safety",
    }),
  ],
  expectedConflictPairs: [["cleanup_remove", "cleanup_erase_guard"]],
  expectedNonConflictPairs: [],
};
