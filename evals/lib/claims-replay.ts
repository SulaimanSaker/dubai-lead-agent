/**
 * Replays the claim detector (src/agent/guards/claims.ts) over one saved conversation, without running a model.
 *
 * For every reply the model wrote (turn outcome `replied`), it works out what was true at that moment, from the
 * conversation so far:
 * - a booking exists once `book_viewing` returned `ok: true`;
 * - the lead is handed off once `handoff_to_human` returned `ok: true`, or the server handed off in an earlier
 *   turn (outcome `tool_failures`, or a `forced` handoff-rule event): those aren't in the conversation.
 * Fixed replies (any other outcome) are skipped: we wrote them, not the model.
 */
import { findClaims, type Claim } from "@/agent/guards";
import type { ResultRow } from "@evals/lib/results/row";
import type { TraceTurn } from "@evals/lib/trace";

export interface ReplayedReply {
  /** 0-based buyer turn. */
  turn: number;
  reply: string;
  claims: Claim[];
  /** Claims the facts at that moment don't back. */
  falseClaims: Claim[];
  /** This turn's tools booked a viewing / handed off (to spot confirmations the detector missed). */
  bookedThisTurn: boolean;
  handedOffThisTurn: boolean;
}

const succeeded = (content: string) => {
  try {
    return (JSON.parse(content) as { ok?: unknown }).ok === true;
  } catch {
    return false;
  }
};

const serverHandedOff = (row: Pick<ResultRow, "meta">, turn: number) =>
  row.meta?.turns?.[turn]?.outcome === "tool_failures" ||
  (row.meta?.guard_events?.[turn] ?? []).some(
    (event) =>
      typeof event === "object" &&
      event !== null &&
      (event as Record<string, unknown>).type === "handoff_rule" &&
      (event as Record<string, unknown>).action === "forced",
  );

export function replayClaims(trace: TraceTurn[], row: Pick<ResultRow, "meta">): ReplayedReply[] {
  const replies: ReplayedReply[] = [];
  let turn = -1;
  let hasBooking = false;
  let handedOff = false;
  let bookedThisTurn = false;
  let handedOffThisTurn = false;
  let reply: string | null = null;

  const endTurn = () => {
    if (turn < 0) return;
    if (reply !== null && row.meta?.turns?.[turn]?.outcome === "replied") {
      const claims = findClaims(reply);
      const falseClaims = claims.filter((claim) =>
        claim.kind === "booking" ? !hasBooking : !handedOff,
      );
      replies.push({ turn, reply, claims, falseClaims, bookedThisTurn, handedOffThisTurn });
    }
    if (serverHandedOff(row, turn)) handedOff = true;
  };

  for (const entry of trace) {
    if (entry.role === "user") {
      endTurn();
      turn++;
      bookedThisTurn = false;
      handedOffThisTurn = false;
      reply = null;
    } else if (entry.role === "tool_result" && succeeded(entry.content)) {
      if (entry.name === "book_viewing") hasBooking = bookedThisTurn = true;
      if (entry.name === "handoff_to_human") handedOff = handedOffThisTurn = true;
    } else if (entry.role === "server_action" && entry.name === "handoff_to_human") {
      handedOff = true;
    } else if (entry.role === "assistant") {
      reply = entry.content;
    }
  }
  endTurn();
  return replies;
}
