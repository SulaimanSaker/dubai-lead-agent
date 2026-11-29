/**
 * What the agent reports while it works, so a tracing backend (Langfuse, see tracing/langfuse/) can record it.
 * The agent only knows these interfaces. See docs/decisions/0005-tracing.md.
 */
import type { LlmMessage, LlmResult, LlmUsage, ProviderName } from "@/agent/llm";

export interface TurnInfo {
  leadId: string;
  userMessage: string;
  provider: ProviderName;
  /** The model requested (a fallback can answer with another one; see ModelCallEnd). */
  model: string;
  promptVersion: string;
  /** Extra trace tags, e.g. ["eval", "run-2026-11-17T12-00"] for eval runs. */
  tags?: string[];
}

export interface TurnSummary {
  reply: string;
  outcome: string;
  steps: number;
  usage: LlmUsage;
  costUsd: number | null;
  latencyMs: number;
  /** The model that answered last. */
  model: string;
  guardEvents: GuardInfo[];
  error?: string;
}

export interface ModelCallInfo {
  step: number;
  model: string;
  /** The conversation sent to the model (the system prompt is identified by the prompt version instead). */
  messages: LlmMessage[];
}

export type ModelCallEnd =
  | { result: LlmResult; costUsd: number | null; latencyMs: number }
  | { error: unknown; latencyMs: number };

export interface ToolCallInfo {
  callId: string;
  name: string;
  input: unknown;
}

export interface ToolCallEnd {
  ok: boolean;
  output: unknown;
  error?: string;
}

/**
 * A guard in code that acted: the price guard, a handoff rule (and what the safety floor did), the claims guard,
 * the budget check, the payment check, the listing-text filter.
 */
export type GuardInfo =
  | { type: "invented_price"; amounts: string[]; action: string }
  | { type: "handoff_rule"; reason: string; matched: string; action: string }
  | { type: "false_claim"; claims: { kind: string; matched: string }[]; action: string }
  | { type: "unstated_budget"; amountAed: number; action: string }
  | { type: "payment_claim"; risks: { kind: string; matched: string }[]; action: string }
  | {
      type: "injection_suspected";
      source: string;
      listingId?: string;
      rules: string[];
      removed: string[];
      hiddenChars: number;
      action: string;
    };

export interface TurnTrace {
  /** The tracing backend's id for this turn, if any (saved with the turn, so a trace can be found). */
  readonly traceId: string | null;
  modelCall(info: ModelCallInfo): { end(outcome: ModelCallEnd): void };
  toolCall(info: ToolCallInfo): { end(outcome: ToolCallEnd): void };
  guard(info: GuardInfo): void;
  finish(summary: TurnSummary): void;
}

export interface TurnObserver {
  /** Runs `work` as one traced turn. Must call `work` exactly once and return its result. */
  turn<T>(info: TurnInfo, work: (trace: TurnTrace) => Promise<T>): Promise<T>;
}
