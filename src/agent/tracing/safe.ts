/**
 * Observers must never break a chat: `safeTrace` wraps every call, and errors are logged, not thrown.
 */
import { NOOP_TRACE, noopSpan } from "@/agent/tracing/noop";
import type { TurnInfo, TurnObserver, TurnTrace } from "@/agent/tracing/types";

let warned = false;
function report(error: unknown) {
  if (warned) return;
  warned = true; // once per process: a broken tracer shouldn't flood the logs
  console.error("[tracing] observer failed; tracing errors are ignored from now on:", error);
}

function attempt<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (error) {
    report(error);
    return fallback;
  }
}

/** Wrap a trace so that no observer error can reach the agent. */
export function safeTrace(trace: TurnTrace): TurnTrace {
  const safeSpan = <E>(span: { end(outcome: E): void }) => ({
    end: (outcome: E) => attempt(() => span.end(outcome), undefined),
  });
  return {
    get traceId() {
      return attempt(() => trace.traceId, null);
    },
    modelCall: (info) => safeSpan(attempt(() => trace.modelCall(info), noopSpan)),
    toolCall: (info) => safeSpan(attempt(() => trace.toolCall(info), noopSpan)),
    guard: (info) => attempt(() => trace.guard(info), undefined),
    finish: (summary) => attempt(() => trace.finish(summary), undefined),
  };
}

/**
 * Run a turn through an observer without ever letting the observer break it:
 * - the observer fails before `work` starts → `work` runs untraced;
 * - the observer fails while or after `work` runs → we wait for that same run and return its result;
 * - `work` itself throws → that error passes through unchanged.
 * `work` runs at most once: a turn has side effects (bookings), so running it twice is never safe.
 */
export async function observeTurn<T>(
  observer: TurnObserver,
  info: TurnInfo,
  work: (trace: TurnTrace) => Promise<T>,
): Promise<T> {
  const run: { started?: Promise<T> } = {};
  try {
    return await observer.turn(info, (trace) => {
      run.started ??= work(safeTrace(trace));
      return run.started;
    });
  } catch (error) {
    if (!run.started) {
      report(error);
      return work(NOOP_TRACE);
    }
    // The turn already started: its own outcome wins. If it failed, that error is the real one.
    const value = await run.started;
    report(error);
    return value;
  }
}
