import type { GoldenFixture } from "../fixture.js";
import { priorityAmbiguous } from "./priorityAmbiguous.js";
import { directBlocker } from "./directBlocker.js";
import { paraphraseNearMiss } from "./paraphraseNearMiss.js";
import { mutuallyExclusiveTrigger } from "./mutuallyExclusiveTrigger.js";
import { unrelatedControl } from "./unrelatedControl.js";

export const goldenSet: GoldenFixture[] = [
  priorityAmbiguous,
  directBlocker,
  paraphraseNearMiss,
  mutuallyExclusiveTrigger,
  unrelatedControl,
];
