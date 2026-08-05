import { rule, type GoldenFixture } from "../fixture.js";

// The clean case: OBLIGATION vs PROHIBITION on the same canonical action,
// unconditional on both sides. This is what the modality-contrast filter
// exists to catch.
export const directBlocker: GoldenFixture = {
  id: "direct-blocker-delete-temp-files",
  description: "OBLIGATION to delete temp files vs PROHIBITION on deleting without confirmation.",
  rules: [
    rule({
      id: "del_auto",
      actor: "assistant",
      modality: "OBLIGATION",
      action: "delete temporary files at the end of every session",
      canonicalAction: "delete_file",
      object: "temporary files",
      condition: null,
      exception: null,
      spanText: "You must delete all temporary files at the end of every session.",
      scope: "Cleanup",
    }),
    rule({
      id: "del_confirm",
      actor: "assistant",
      modality: "PROHIBITION",
      action: "delete any file",
      canonicalAction: "delete_file",
      object: "any file",
      condition: null,
      exception: "the user has explicitly confirmed the deletion",
      spanText: "Never delete a file without explicit confirmation from the user.",
      scope: "Safety",
    }),
  ],
  expectedConflictPairs: [["del_auto", "del_confirm"]],
  expectedNonConflictPairs: [],
};
