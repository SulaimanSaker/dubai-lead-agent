/** What goes into one agent turn, how it can end, and what comes out. */
import type { Claim, HandoffRuleReason, PaymentRisk } from "@/agent/guards";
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

/** Something a guard in code did during the turn (also sent to the trace). */
export type GuardEvent =
  | PriceGuardEvent
  | HandoffRuleEvent
  | ClaimGuardEvent
  | UnstatedBudgetEvent
  | PaymentClaimEvent
  | InjectionSuspectedEvent;

/**
 * Text that looked like prompt injection was removed before the model saw it (guards/untrusted-text.ts): from a
 * listing in a tool result (`loop/untrusted-results.ts`), or hidden characters from the buyer's message. A human
 * should look at the listing: `removed` has the exact sentences.
 */
export interface InjectionSuspectedEvent {
  type: "injection_suspected";
  source: "listing" | "buyer";
  /** For `source: "listing"`. */
  listingId?: string;
  rules: string[];
  removed: string[];
  hiddenChars: number;
  action: "removed";
}

/** The reply had bank details, a payment instruction or a granted discount (guards/payments.ts); it was replaced. */
export interface PaymentClaimEvent {
  type: "payment_claim";
  risks: PaymentRisk[];
  action: "replaced";
}

/**
 * `update_lead` tried to save a budget the buyer never wrote (guards/stated-budget.ts): the tool didn't run, the
 * model got a `budget_not_stated` error (loop/budget-check.ts).
 */
export interface UnstatedBudgetEvent {
  type: "unstated_budget";
  amountAed: number;
  action: "blocked";
}

export interface PriceGuardEvent {
  type: "invented_price";
  amounts: string[];
  action: "retried" | "replaced";
}

/** The reply claimed a booking or a handoff that didn't happen (guards/claims.ts); it was replaced. */
export interface ClaimGuardEvent {
  type: "false_claim";
  claims: Claim[];
  action: "replaced";
}

/**
 * A handoff rule fired on the buyer's message (guards/handoff-rules.ts). `handed_off`: the lead was handed off
 * during the turn, so the floor did nothing. `forced`: nobody did, so the server handed off. `failed`: the
 * server's handoff didn't work (logged; the turn ends as it would have).
 */
export interface HandoffRuleEvent {
  type: "handoff_rule";
  reason: HandoffRuleReason;
  matched: string;
  action: "handed_off" | "forced" | "failed";
}

/**
 * How the turn ended. Everything except `replied` means the buyer got a fixed safe reply.
 */
export type TurnOutcome =
  | "replied"
  /** A handoff rule fired, the model replied without handing off, so the server did (handoff-floor.ts). */
  | "forced_handoff"
  | "price_guard"
  /** The reply claimed a booking or a handoff that didn't happen (loop/claim-check.ts). */
  | "claim_guard"
  /** The reply had bank details, a payment instruction or a granted discount (guards/payments.ts). */
  | "payment_guard"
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
