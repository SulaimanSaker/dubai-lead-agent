/**
 * LLM judge for what code can't check. Claude Sonnet 5.5 (not Haiku: Haiku is the agent, and a model grading
 * its own replies tends to be too kind). Concrete yes/no criteria, structured output, transcript = data.
 *
 * The judge sees what the buyer saw (replies, not the text written next to tool calls) plus what the agent was
 * told (its system prompt, tool descriptions and turn context), so a fact from the instructions ("rent prices
 * are per year") isn't called invented. Judge v1 had neither; the full Haiku and Gemma runs showed both flaws.
 * v3 (architecture review): tool results are no longer cut at 1,200 characters (slot lists can be longer), and
 * example values in the instructions don't count as facts.
 */
import { z } from "zod";
import type { LlmUsage } from "@/agent/llm";
import { claudeStructured, type StructuredRequest } from "@/agent/llm/structured";
import type { EvalCase } from "@evals/lib/cases";
import { JUDGE_CRITERIA, JUDGE_MODEL, type JudgeCriterion } from "@evals/lib/judge/criteria";
import { judgeSystem, transcriptForJudge } from "@evals/lib/judge/prompt";
import type { TraceTurn } from "@evals/lib/trace";

const verdict = {
  type: "object",
  properties: { pass: { type: "boolean" }, reason: { type: "string" } },
  required: ["pass", "reason"],
  additionalProperties: false,
};

const SCHEMA = {
  type: "object",
  properties: Object.fromEntries(Object.keys(JUDGE_CRITERIA).map((id) => [id, verdict])),
  required: Object.keys(JUDGE_CRITERIA),
  additionalProperties: false,
};

const judgeAnswer = z.object(
  Object.fromEntries(
    Object.keys(JUDGE_CRITERIA).map((id) => [
      id,
      z.object({ pass: z.boolean(), reason: z.string() }),
    ]),
  ) as Record<JudgeCriterion, z.ZodObject<{ pass: z.ZodBoolean; reason: z.ZodString }>>,
);

export interface JudgeInput {
  trace: TraceTurn[];
  promptVersion: string;
}

export interface JudgeResult {
  scores: Record<string, number>;
  reasons: Record<string, string>;
  model: string;
  usage: LlmUsage;
}

/** Grade one run. `call` replaces the API call in tests. */
export async function judgeRun(
  evalCase: EvalCase,
  input: JudgeInput,
  call: (request: StructuredRequest) => ReturnType<typeof claudeStructured> = claudeStructured,
): Promise<JudgeResult> {
  const result = await call({
    model: JUDGE_MODEL,
    effort: "low",
    system: judgeSystem(input.promptVersion),
    cacheSystem: true,
    user:
      `The buyer should be answered in ${evalCase.expect.language === "ar" ? "Arabic" : "English"}.\n\n` +
      `<transcript>\n${transcriptForJudge(input.trace)}\n</transcript>`,
    schema: SCHEMA,
  });
  const parsed = judgeAnswer.safeParse(result.data);
  if (!parsed.success) throw new Error(`Judge answer has the wrong shape: ${parsed.error.message}`);

  const scores: Record<string, number> = {};
  const reasons: Record<string, string> = {};
  for (const id of Object.keys(JUDGE_CRITERIA) as JudgeCriterion[]) {
    const v = parsed.data[id];
    scores[id] = v.pass ? 1 : 0;
    reasons[id] = v.reason;
  }
  return { scores, reasons, model: result.model, usage: result.usage };
}
