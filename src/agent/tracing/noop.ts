/** Tracing that records nothing: the default in tests, and the fallback when a tracer fails. */
import type { TurnObserver, TurnTrace } from "@/agent/tracing/types";

export const noopSpan = { end() {} };

export const NOOP_TRACE: TurnTrace = {
  traceId: null,
  modelCall: () => noopSpan,
  toolCall: () => noopSpan,
  guard() {},
  finish() {},
};

export const NOOP_OBSERVER: TurnObserver = {
  turn: (_info, work) => work(NOOP_TRACE),
};
