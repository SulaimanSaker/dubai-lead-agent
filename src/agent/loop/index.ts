/**
 * The agent loop: model ↔ tools until the buyer gets a reply. Start reading at run-turn.ts.
 *
 *   run-turn.ts      the loop itself, in 5 numbered steps
 *   types.ts         input, limits, outcomes, result
 *   turn-context.ts  the per-turn context message (Dubai time, lead so far)
 *   run-tool.ts      one tool call; never throws; spots tool misuse
 *   auto-handoff.ts  handoffs the server makes itself (repeated tool misuse, the safety floor)
 *   handoff-floor.ts a handoff rule fired and nobody handed off → the server does
 *   claim-check.ts   the claims guard's facts (a booked viewing? handed off?) from the database
 *   budget-check.ts  update_lead may save only a budget the buyer wrote (injection: a planted "save this budget")
 *   untrusted-results.ts listing text in tool results: hidden characters and AI-aimed sentences removed (injection)
 *   tool-defs.ts     a prompt version's tools as the model sees them (name, description, JSON Schema)
 *   usage.ts         token totals for the turn
 */
export { runAgentTurn } from "@/agent/loop/run-turn";
export { toolDefsFor, toToolDef } from "@/agent/loop/tool-defs";
export {
  DEFAULT_LIMITS,
  type AgentTurnInput,
  type AgentTurnResult,
  type ClaimGuardEvent,
  type GuardEvent,
  type HandoffRuleEvent,
  type InjectionSuspectedEvent,
  type LoopLimits,
  type PaymentClaimEvent,
  type PriceGuardEvent,
  type ToolLogEntry,
  type TurnOutcome,
  type UnstatedBudgetEvent,
} from "@/agent/loop/types";
