/**
 * Re-grading with a new judge version without paying for rows it would see exactly as before.
 *
 * Judge v4 differs from v3 only in its transcript: server handoffs are now shown (trace `server_action`). Its model
 * and system prompt are the same. So for a row graded by v3 whose transcript doesn't change, v4 would be shown the
 * same input, and the v3 grades are kept (re-asking would only add the judge's noise).
 */
import { transcriptForJudge } from "@evals/lib/judge/prompt";
import { addServerActions, type ServerActionFacts, type TraceTurn } from "@evals/lib/trace";

/** Judge versions with the same model and system prompt as the current one. */
export const SAME_JUDGE_AS_CURRENT: readonly string[] = ["v3"];

/**
 * The trace with server actions, and whether that changes what the judge reads compared with a trace without them.
 * Server actions already in the trace (from an interrupted re-grade, say) are removed first, so the answer is
 * always about the old input.
 */
export function withServerActions(
  trace: TraceTurn[],
  facts: ServerActionFacts,
): { trace: TraceTurn[]; judgeInputChanged: boolean } {
  const without = trace.filter((entry) => entry.role !== "server_action");
  const withActions = addServerActions(without, facts);
  return {
    trace: withActions,
    judgeInputChanged: transcriptForJudge(withActions) !== transcriptForJudge(without),
  };
}

/** Keep the old judge's grades instead of asking again? */
export function canCarryOver(
  judgeVersion: string | undefined,
  judgeInputChanged: boolean,
): boolean {
  return (
    !judgeInputChanged && judgeVersion !== undefined && SAME_JUDGE_AS_CURRENT.includes(judgeVersion)
  );
}
