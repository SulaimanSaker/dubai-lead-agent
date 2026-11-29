import type { TurnInfo, TurnObserver, TurnTrace } from "@/agent/tracing";

export type RecordedEvent =
  | { kind: "turn"; info: TurnInfo }
  | { kind: "model:start"; step: number; messages: number }
  | { kind: "model:end"; ok: boolean; stop?: string; costUsd?: number | null }
  | { kind: "tool:start"; name: string }
  | { kind: "tool:end"; name: string; ok: boolean }
  | { kind: "guard"; action: string; amounts: string[] }
  | { kind: "guard:handoff"; action: string; reason: string }
  | { kind: "guard:claim"; action: string; claims: string[] }
  | { kind: "guard:budget"; action: string; amountAed: number }
  | { kind: "guard:payment"; action: string; risks: string[] }
  | { kind: "guard:injection"; action: string; source: string }
  | { kind: "finish"; outcome: string; costUsd: number | null };

/** An observer that writes down what the agent reported, in order. For tests. */
export class RecordingObserver implements TurnObserver {
  readonly events: RecordedEvent[] = [];

  turn<T>(info: TurnInfo, work: (trace: TurnTrace) => Promise<T>): Promise<T> {
    this.events.push({ kind: "turn", info });
    const events = this.events;
    const trace: TurnTrace = {
      traceId: "trace-recorded",
      modelCall(call) {
        events.push({ kind: "model:start", step: call.step, messages: call.messages.length });
        return {
          end(outcome) {
            events.push(
              "error" in outcome
                ? { kind: "model:end", ok: false }
                : {
                    kind: "model:end",
                    ok: true,
                    stop: outcome.result.stop,
                    costUsd: outcome.costUsd,
                  },
            );
          },
        };
      },
      toolCall(call) {
        events.push({ kind: "tool:start", name: call.name });
        return {
          end(outcome) {
            events.push({ kind: "tool:end", name: call.name, ok: outcome.ok });
          },
        };
      },
      guard(info) {
        events.push(
          info.type === "invented_price"
            ? { kind: "guard", action: info.action, amounts: info.amounts }
            : info.type === "handoff_rule"
              ? { kind: "guard:handoff", action: info.action, reason: info.reason }
              : info.type === "false_claim"
                ? {
                    kind: "guard:claim",
                    action: info.action,
                    claims: info.claims.map((c) => c.kind),
                  }
                : info.type === "unstated_budget"
                  ? { kind: "guard:budget", action: info.action, amountAed: info.amountAed }
                  : info.type === "payment_claim"
                    ? {
                        kind: "guard:payment",
                        action: info.action,
                        risks: info.risks.map((r) => r.kind),
                      }
                    : { kind: "guard:injection", action: info.action, source: info.source },
        );
      },
      finish(summary) {
        events.push({ kind: "finish", outcome: summary.outcome, costUsd: summary.costUsd });
      },
    };
    return work(trace);
  }

  kinds(): string[] {
    return this.events.map((event) => event.kind);
  }
}
