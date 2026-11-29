/**
 * Tracing, as the agent sees it: an interface and nothing else. No tracing SDK is loaded from here.
 *
 *   types.ts     what the agent reports (TurnObserver → TurnTrace: model calls, tool calls, guard, finish)
 *   safe.ts      observeTurn + safeTrace: a broken tracer can never break a chat
 *   noop.ts      tracing that records nothing (tests, fallback)
 *   langfuse/    the one real backend; import it from @/agent/tracing/langfuse (ADR 0005)
 */
export type {
  GuardInfo,
  ModelCallEnd,
  ModelCallInfo,
  ToolCallEnd,
  ToolCallInfo,
  TurnInfo,
  TurnObserver,
  TurnSummary,
  TurnTrace,
} from "@/agent/tracing/types";
export { NOOP_OBSERVER, NOOP_TRACE } from "@/agent/tracing/noop";
export { observeTurn, safeTrace } from "@/agent/tracing/safe";
