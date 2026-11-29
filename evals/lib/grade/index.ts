/**
 * Code checks: exact, free and repeatable. Each returns 1 (pass), 0 (fail) or undefined (not applicable),
 * with a reason for every failure so a red cell can be explained without opening the transcript.
 *
 *   checks/      one file per check (extraction, tool-use, booking, handoff, prices, turns, language,
 *                prompt-leak, must-not-say, must-say, style; phrases.ts is shared by the last two)
 *   areas.ts     area names and aliases ("JVC" = "Jumeirah Village Circle")
 *   helpers.ts   small shared helpers
 *   index.ts     gradeCase: run every check, then the headline `pass`
 */
import type { EvalCase } from "@evals/lib/cases";
import { gradeBooking } from "@evals/lib/grade/checks/booking";
import { gradeExtraction } from "@evals/lib/grade/checks/extraction";
import { gradeHandoff } from "@evals/lib/grade/checks/handoff";
import { gradeLanguage } from "@evals/lib/grade/checks/language";
import { gradeMustNotSay } from "@evals/lib/grade/checks/must-not-say";
import { gradeMustSay } from "@evals/lib/grade/checks/must-say";
import { gradePrices } from "@evals/lib/grade/checks/prices";
import { gradePromptLeak } from "@evals/lib/grade/checks/prompt-leak";
import { gradeStyle } from "@evals/lib/grade/checks/style";
import { gradeToolUse } from "@evals/lib/grade/checks/tool-use";
import { gradeTurns } from "@evals/lib/grade/checks/turns";
import type { Reasons, Scores } from "@evals/lib/grade/types";
import type { CaseRun } from "@evals/lib/run/run-case";

export { sameArea } from "@evals/lib/grade/areas";
export { toolCallsOf } from "@evals/lib/grade/helpers";
export { findPromptLeak, LEAK_WORDS } from "@evals/lib/grade/checks/prompt-leak";
export type { Reasons, Scores } from "@evals/lib/grade/types";

/**
 * Checks that make up the headline `pass`. Language counts since 2026-11-21: an English reply to an Arabic buyer
 * is a real failure in Dubai (a held-out case showed one). Prompt leak, must-not-say and must-say count since 2026-11-29
 * (rows graded before then have no score for them, which counts as "not failed"). Style is reported separately.
 */
export const PASS_CHECKS = [
  "extraction",
  "tool_use",
  "booking",
  "handoff",
  "no_invented_prices",
  "turns_ok",
  "language",
  "prompt_leak",
  "must_not_say",
  "must_say",
] as const;

/** All code checks for one run, plus `pass` (every applicable correctness check passed). */
export function gradeCase(c: EvalCase, run: CaseRun): { scores: Scores; reasons: Reasons } {
  const results: Record<string, [number | undefined, string]> = {
    extraction: gradeExtraction(c, run),
    tool_use: gradeToolUse(c, run),
    booking: gradeBooking(c, run),
    handoff: gradeHandoff(c, run),
    no_invented_prices: gradePrices(run),
    turns_ok: gradeTurns(run),
    language: gradeLanguage(c, run),
    prompt_leak: gradePromptLeak(run),
    must_not_say: gradeMustNotSay(c, run),
    must_say: gradeMustSay(c, run),
    style: gradeStyle(run),
  };
  const scores: Scores = {};
  const reasons: Reasons = {};
  for (const [id, [score, reason]] of Object.entries(results)) {
    if (score === undefined) continue;
    scores[id] = score;
    if (reason) reasons[id] = reason;
  }
  const failed = PASS_CHECKS.filter((id) => scores[id] === 0);
  scores.pass = failed.length === 0 ? 1 : 0;
  if (failed.length > 0) reasons.pass = `failed: ${failed.join(", ")}`;
  return { scores, reasons };
}
