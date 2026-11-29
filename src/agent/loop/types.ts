/** What goes into one agent turn, how it can end, and what comes out. */
import type { LlmMessage, LlmProvider, LlmUsage } from "@/agent/llm";
import type { PromptVersion } from "@/agent/prompts";
import type { TurnTrace } from "@/agent/tracing";
import type { Db } from "@/db/client";

export interface LoopLimits {
  /** Model calls per buyer message. */
  maxSteps: number;
  /** Wall-clock budget per buyer message. The running model call is aborted when it is used up. */
  timeoutMs: number;
  /** The same tool failing this often in one turn → automatic handoff to a human. */
  maxToolFailures: number;
}

export const DEFAULT_LIMITS: LoopLimits = { maxSteps: 8, timeoutMs: 90_000, maxToolFailures: 3 };

export interface AgentTurnInput {
  provider: LlmProvider;
  db: Db;
  leadId: string;
  /** The saved conversation before this message. */
  history: LlmMessage[];
  userMessage: string;
  now: Date;
  prompt?: PromptVersion;
  limits?: Partial<LoopLimits>;
  /** Where to report model calls, tool calls and guard events (tracing). Default: nowhere. */
  trace?: TurnTrace;
}

export interface ToolLogEntry {
  name: string;
  input: unknown;
  ok: boolean;
  /** Why it failed, if it did. */
  error?: string;
  durationMs: number;
}

export interface GuardEvent {
  type: "invented_price";
  amounts: string[];
  action: "retried" | "replaced";
}

/**
 * How the turn ended. Everything except `replied` means the buyer got a fixed safe reply.
 */
export type TurnOutcome =
  | "replied"
  | "price_guard"
  | "tool_failures"
  | "max_steps"
  | "timeout"
  | "provider_error"
  | "refusal"
  | "cut_off"
  /** A bug or database error in our own code. Logged; the messages so far are kept. */
  | "internal_error";

export interface AgentTurnResult {
  reply: string;
  /** Messages to save, in order: the user message, then every assistant and tool message of this turn. */
  newMessages: LlmMessage[];
  outcome: TurnOutcome;
  toolLog: ToolLogEntry[];
  guardEvents: GuardEvent[];
  /** Summed over every model call of the turn. */
  usage: LlmUsage;
  /** Estimated USD cost of all model calls (src/agent/llm/pricing.ts); null if a model has no known price. */
  costUsd: number | null;
  steps: number;
  latencyMs: number;
  provider: string;
  /** The model that answered last (can differ from the requested one after a fallback). */
  model: string;
  promptVersion: string;
  /** Set when the loop could not finish normally: the error behind `outcome`. */
  error?: string;
}
