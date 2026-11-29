/**
 * Langfuse: the tracing backend. The only folder allowed to import @langfuse/* and @opentelemetry/* (ESLint).
 *
 *   setup.ts     start / flush / stop OpenTelemetry with Langfuse's span processor (once per process)
 *   config.ts    LANGFUSE_* settings; tracing is off without both keys
 *   observer.ts  one Langfuse trace per buyer message, one session per lead
 *   trace.ts     model calls, tool calls and the price guard as Langfuse observations
 *   format.ts    messages and token counts in Langfuse's shape
 */
import { langfuseObserver } from "@/agent/tracing/langfuse/observer";
import type { TurnObserver } from "@/agent/tracing/types";

export { langfuseObserver } from "@/agent/tracing/langfuse/observer";
export {
  flushTracing,
  isTracingOn,
  startTracing,
  stopTracing,
} from "@/agent/tracing/langfuse/setup";

/** The observer the app uses: Langfuse (it runs turns untraced when tracing isn't started). */
export function getTurnObserver(): TurnObserver {
  return langfuseObserver;
}
