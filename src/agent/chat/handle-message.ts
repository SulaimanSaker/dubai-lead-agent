/** One buyer message, end to end: lead → conversation → agent loop → save → reply. */
import { randomUUID } from "node:crypto";
import { buyerMessageSchema } from "@/agent/chat/input";
import { oneAtATime } from "@/agent/chat/one-at-a-time";
import { getLeadView, type LeadView } from "@/agent/leads";
import { getProvider, type LlmProvider } from "@/agent/llm";
import { runAgentTurn, type AgentTurnResult, type LoopLimits } from "@/agent/loop";
import { CURRENT_PROMPT, type PromptVersion } from "@/agent/prompts";
import { appendMessages, getDb, loadConversation } from "@/agent/store";
import { NOOP_OBSERVER, observeTurn, type TurnObserver } from "@/agent/tracing";
import { getTurnObserver } from "@/agent/tracing/langfuse";
import type { Db } from "@/db/client";
import { ensureLead } from "@/tools/lib/leads";

export interface ChatDeps {
  db: Db;
  provider: LlmProvider;
  now: () => Date;
  newId: () => string;
  limits?: Partial<LoopLimits>;
  /** Tracing. Default in tests: none; in the app: Langfuse when its keys are set. */
  observer?: TurnObserver;
  /** Extra trace tags (evals tag their runs). */
  traceTags?: string[];
  /** The prompt version to use. Default: CURRENT_PROMPT (evals compare versions). */
  prompt?: PromptVersion;
}

export interface ChatResponse {
  leadId: string;
  reply: string;
  outcome: AgentTurnResult["outcome"];
  provider: string;
  model: string;
  lead: LeadView;
}

function defaultDeps(): ChatDeps {
  return {
    db: getDb(),
    provider: getProvider(),
    now: () => new Date(),
    newId: randomUUID,
    observer: getTurnObserver(),
  };
}

/**
 * Handle one buyer message end to end: create the lead if needed, load the conversation, run the agent,
 * save the new messages, and return the reply with the updated lead.
 *
 * Throws a ZodError for invalid input (the API route turns it into a 400).
 */
export async function handleBuyerMessage(
  input: unknown, // a BuyerMessage, validated below
  deps: ChatDeps = defaultDeps(),
): Promise<ChatResponse> {
  const { leadId: givenId, message } = buyerMessageSchema.parse(input);
  const leadId = givenId ?? deps.newId();
  return oneAtATime(leadId, () => runTurn(leadId, message, deps));
}

async function runTurn(leadId: string, message: string, deps: ChatDeps): Promise<ChatResponse> {
  const now = deps.now();
  const prompt = deps.prompt ?? CURRENT_PROMPT;

  await ensureLead({ db: deps.db, leadId, now });
  const history = await loadConversation(deps.db, leadId);
  const turnInfo = {
    leadId,
    userMessage: message,
    provider: deps.provider.name,
    model: deps.provider.model,
    promptVersion: prompt.version,
    ...(deps.traceTags && { tags: deps.traceTags }),
  };
  const { result, traceId } = await observeTurn(
    deps.observer ?? NOOP_OBSERVER,
    turnInfo,
    async (trace) => {
      const result = await runAgentTurn({
        provider: deps.provider,
        db: deps.db,
        leadId,
        history,
        userMessage: message,
        now,
        limits: deps.limits,
        prompt,
        trace,
      });
      trace.finish({
        reply: result.reply,
        outcome: result.outcome,
        steps: result.steps,
        usage: result.usage,
        costUsd: result.costUsd,
        latencyMs: result.latencyMs,
        model: result.model,
        guardEvents: result.guardEvents,
        ...(result.error && { error: result.error }),
      });
      return { result, traceId: trace.traceId };
    },
  );

  await appendMessages(deps.db, leadId, result.newMessages, now, {
    provider: result.provider,
    model: result.model,
    promptVersion: result.promptVersion,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    cachedInputTokens: result.usage.cachedInputTokens,
    cacheWriteInputTokens: result.usage.cacheWriteInputTokens,
    costUsd: result.costUsd,
    latencyMs: result.latencyMs,
    outcome: result.outcome,
    guardEvents: result.guardEvents,
    traceId,
  });

  const lead = await getLeadView(deps.db, leadId);
  if (!lead) throw new Error(`Lead ${leadId} disappeared during the turn`);
  return {
    leadId,
    reply: result.reply,
    outcome: result.outcome,
    provider: result.provider,
    model: result.model,
    lead,
  };
}
