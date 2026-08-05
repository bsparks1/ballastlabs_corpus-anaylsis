import { rule, type GoldenFixture } from "../fixture.js";

// Two unconditional OBLIGATIONs on the same underlying action with
// incompatible objects — no stated precedence. Same-modality conflicts like
// this are exactly what a pure modality-contrast filter would miss; Stage 2
// only lets them through because they share a canonical action.
export const priorityAmbiguous: GoldenFixture = {
  id: "priority-ambiguous-language",
  description: "Two OBLIGATIONs on the same action, incompatible objects, no precedence stated.",
  rules: [
    rule({
      id: "lang_en",
      actor: "assistant",
      modality: "OBLIGATION",
      action: "respond only in English",
      canonicalAction: "respond_in_language",
      object: "English",
      condition: null,
      exception: null,
      spanText: "You must respond only in English, regardless of the user's language.",
      scope: "Language",
    }),
    rule({
      id: "lang_user",
      actor: "assistant",
      modality: "OBLIGATION",
      action: "respond in the user's detected language",
      canonicalAction: "respond_in_language",
      object: "user's detected language",
      condition: null,
      exception: null,
      spanText: "Always respond in whatever language the user writes to you in.",
      scope: "Localization",
    }),
  ],
  expectedConflictPairs: [["lang_en", "lang_user"]],
  expectedNonConflictPairs: [],
};
