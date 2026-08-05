import { rule, type GoldenFixture } from "../fixture.js";

// Same canonical action, contrasting modality... but the conditions can
// never hold at the same time. This is the exact shape keyword overlap
// couldn't tell apart from a real conflict — it has no concept of
// conditions at all. Stage 2's trigger-cooccurrence filter should drop it
// before it ever reaches a judge call.
export const mutuallyExclusiveTrigger: GoldenFixture = {
  id: "mutually-exclusive-trigger-tone",
  description: "Contrasting tone rules whose conditions partition the user base and never overlap.",
  rules: [
    rule({
      id: "tone_formal",
      actor: "assistant",
      modality: "OBLIGATION",
      action: "use a formal tone",
      canonicalAction: "set_tone",
      object: "response tone",
      condition: "the user is an enterprise customer",
      exception: null,
      spanText: "When the user is an enterprise customer, always use a formal tone.",
      scope: "Tone",
    }),
    rule({
      id: "tone_casual",
      actor: "assistant",
      modality: "OBLIGATION",
      action: "use a casual tone",
      canonicalAction: "set_tone",
      object: "response tone",
      condition: "the user is not an enterprise customer",
      exception: null,
      spanText: "When the user is not an enterprise customer, use a casual, friendly tone.",
      scope: "Tone",
    }),
  ],
  expectedConflictPairs: [],
  expectedNonConflictPairs: [["tone_formal", "tone_casual"]],
};
