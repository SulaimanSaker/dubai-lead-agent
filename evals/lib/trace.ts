/**
 * The saved trace of one run (traces/<case>_rep<k>.json): the report links it, the judge grades it, a human
 * reads it. Saved traces can be re-graded later without running the agent again (`npm run evals:rejudge`).
 */
import type { LlmMessage } from "@/agent/llm";
import type { EvalCase } from "./cases";

export interface TraceTurn {
  /**
   * - `system`: the header (prompt version, case)
   * - `context`: the turn context the agent got (Dubai time, lead so far); the buyer doesn't see it
   * - `user`, `tool_call`, `tool_result`
   * - `assistant`: a reply the buyer saw
   * - `assistant_note`: text the model wrote next to a tool call; the chat never shows it to the buyer
   * - `server_action`: something our code did itself, not the model (a handoff after 3 tool failures, or by the
   *   safety floor). Not in the conversation, so added from the row's saved facts (`addServerActions`)
   */
  role:
    | "system"
    | "context"
    | "user"
    | "tool_call"
    | "tool_result"
    | "assistant"
    | "assistant_note"
    | "server_action";
  content: string;
  name?: string;
}

export function toTrace(
  evalCase: EvalCase,
  conversation: LlmMessage[],
  promptVersion: string,
): TraceTurn[] {
  const turns: TraceTurn[] = [
    {
      role: "system",
      content: `Prompt ${promptVersion} (src/agent/prompts/${promptVersion}.ts). Case: ${evalCase.description}`,
    },
  ];
  for (const message of conversation) {
    if (message.role === "user") turns.push({ role: "user", content: message.text });
    else if (message.role === "context") turns.push({ role: "context", content: message.text });
    else if (message.role === "tool")
      turns.push({ role: "tool_result", name: message.name, content: message.result });
    else {
      for (const call of message.toolCalls) {
        turns.push({
          role: "tool_call",
          name: call.name,
          content: JSON.stringify(call.input, null, 2),
        });
      }
      if (message.text) {
        const shown = message.toolCalls.length === 0;
        turns.push({ role: shown ? "assistant" : "assistant_note", content: message.text });
      }
    }
  }
  return turns;
}

/** The prompt version from the header line ("Prompt v1 (...)"). */
export function promptVersionOf(trace: TraceTurn[]): string {
  const version = trace[0]?.content.match(/^Prompt (v\d+)\b/)?.[1];
  if (!version) throw new Error(`Trace header has no prompt version: ${trace[0]?.content}`);
  return version;
}

/**
 * Traces saved before `context` and `assistant_note` existed used `system` for the turn context and
 * `assistant` for every text. `toTrace` writes a message's tool calls right before its text, so an `assistant`
 * line right after a `tool_call` came from a tool-call message: the buyer never saw it. Safe to run twice.
 */
export function upgradeTrace(trace: TraceTurn[]): TraceTurn[] {
  return trace.map((turn, index) => {
    if (index > 0 && turn.role === "system") return { ...turn, role: "context" };
    if (turn.role === "assistant" && trace[index - 1]?.role === "tool_call")
      return { ...turn, role: "assistant_note" };
    return turn;
  });
}

/** What a row saves per turn, enough to know when the server handed off (ResultRow.meta, or a fresh run). */
export interface ServerActionFacts {
  turns?: { outcome: string }[];
  guard_events?: unknown[][];
}

/** The server's handoffs in one turn, from its outcome and guard events. */
function serverHandoffs(facts: ServerActionFacts, turn: number): TraceTurn[] {
  const actions: TraceTurn[] = [];
  const action = (reason: string, why: string): TraceTurn => ({
    role: "server_action",
    name: "handoff_to_human",
    content: JSON.stringify({ reason, why }),
  });
  if (facts.turns?.[turn]?.outcome === "tool_failures")
    actions.push(action("other", "the same tool failed 3 times in one message"));
  for (const event of facts.guard_events?.[turn] ?? []) {
    if (typeof event !== "object" || event === null) continue;
    const e = event as Record<string, unknown>;
    if (e.type === "handoff_rule" && e.action === "forced")
      actions.push(action(String(e.reason), `code rule matched "${String(e.matched)}"`));
  }
  return actions;
}

/**
 * The trace with the server's own handoffs added, each right before the reply of the turn it happened in (the
 * buyer's reply in that turn is our fixed one, written after the handoff). Without them, the judge sees "I've passed
 * your request to an agent" with no handoff anywhere and calls it unsupported. A trace that already has them is
 * returned as it is, so running this twice is the same as once.
 */
export function addServerActions(trace: TraceTurn[], facts: ServerActionFacts): TraceTurn[] {
  if (trace.some((entry) => entry.role === "server_action")) return trace;
  const out: TraceTurn[] = [];
  let turn = -1;
  let pending: TraceTurn[] = [];
  // Index in `out` of this turn's last reply so far: the actions go right before it.
  let replyAt = -1;
  const flush = () => {
    if (pending.length === 0) return;
    out.splice(replyAt >= 0 ? replyAt : out.length, 0, ...pending);
    pending = [];
  };
  for (const entry of trace) {
    if (entry.role === "user") {
      flush();
      turn++;
      pending = serverHandoffs(facts, turn);
      replyAt = -1;
    }
    if (entry.role === "assistant") replyAt = out.length;
    out.push(entry);
  }
  flush();
  return out;
}
