/**
 * The LLM judge, for what code checks can't see (does the reply answer? is every fact grounded? professional?).
 *
 *   criteria.ts  the judge model (Sonnet 5.5, not the agent's model), JUDGE_VERSION, the 3 yes/no criteria
 *   prompt.ts    the judge's system prompt (what the agent was told) + the transcript as data
 *   judge.ts     judgeRun: one structured-output call, validated with Zod
 *   combine.ts   code checks + judge → headline `pass`; and back, for re-grading
 *   carry-over.ts which saved rows a new judge version would see exactly as before (kept, not re-judged)
 */
export {
  JUDGE_CRITERIA,
  JUDGE_MODEL,
  JUDGE_VERSION,
  type JudgeCriterion,
} from "@evals/lib/judge/criteria";
export { judgeSystem, TOOL_RESULT_LIMIT, transcriptForJudge } from "@evals/lib/judge/prompt";
export { judgeRun, type JudgeInput, type JudgeResult } from "@evals/lib/judge/judge";
export { codeGradesOf, combineGrades } from "@evals/lib/judge/combine";
export {
  canCarryOver,
  SAME_JUDGE_AS_CURRENT,
  withServerActions,
} from "@evals/lib/judge/carry-over";
