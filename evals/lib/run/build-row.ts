/**
 * The results.jsonl row for one scored (case, rep): grades, cost, tokens, latency. Field names and their order
 * follow Anthropic's eval-report layout (see ResultRow); keep the order, so saved lines stay comparable.
 */
import { modelCallCostUsd } from "@/agent/llm/pricing";
import type { EvalCase } from "@evals/lib/cases";
import { JUDGE_VERSION, type JudgeResult } from "@evals/lib/judge";
import type { CaseRun } from "@evals/lib/run/run-case";

const num = (value: unknown) => (typeof value === "number" ? value : 0);

export interface RowInput {
  evalCase: EvalCase;
  rep: number;
  run: CaseRun;
  promptVersion: string;
  grade: Record<string, number>;
  explanation: Record<string, string>;
  judged?: JudgeResult;
  /** Used when no turn reports a model. */
  requestedModel: string;
  /** When this (case, rep) started (ms), for the wall-clock time. */
  started: number;
}

export function buildRow(input: RowInput) {
  const { evalCase, rep, run, promptVersion, grade, explanation, judged } = input;
  const metas = run.metas;
  const agentCost = metas.reduce<number | null>(
    (sum, meta) => (sum === null || typeof meta.costUsd !== "number" ? null : sum + meta.costUsd),
    0,
  );
  const judgeCost = judged ? modelCallCostUsd("claude", judged.model, judged.usage) : 0;
  const usage = {
    input_tokens: metas.reduce(
      (s, m) => s + num(m.inputTokens) - num(m.cachedInputTokens) - num(m.cacheWriteInputTokens),
      0,
    ),
    output_tokens: metas.reduce((s, m) => s + num(m.outputTokens), 0),
    cache_read_input_tokens: metas.reduce((s, m) => s + num(m.cachedInputTokens), 0),
    cache_creation_input_tokens: metas.reduce((s, m) => s + num(m.cacheWriteInputTokens), 0),
  };
  return {
    prompt_id: evalCase.id,
    rep,
    prompt: evalCase.messages.join("\n---\n"),
    tags: evalCase.tags,
    prompt_version: promptVersion,
    status: "ok",
    grade,
    explanation,
    model: run.turns.at(-1)?.model ?? input.requestedModel,
    usage,
    cost_usd: agentCost === null || judgeCost === null ? null : agentCost + judgeCost,
    latency_s: metas.reduce((s, m) => s + num(m.latencyMs), 0) / 1000,
    tool_calls: run.conversation.reduce(
      (s, m) => s + (m.role === "assistant" ? m.toolCalls.length : 0),
      0,
    ),
    ...(judged && {
      judge_model: judged.model,
      judge_version: JUDGE_VERSION,
      judge_usage: judged.usage,
    }),
    meta: {
      turns: run.turns.map((t) => ({ outcome: t.outcome, reply: t.reply })),
      trace_ids: metas.map((m) => m.traceId ?? null),
      guard_events: metas.map((m) => (Array.isArray(m.guardEvents) ? m.guardEvents : [])),
      agent_cost_usd: agentCost,
      wall_clock_s: (Date.now() - input.started) / 1000,
    },
  };
}
