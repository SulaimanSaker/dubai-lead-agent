/**
 * The agent loop: model ↔ tools until the buyer gets a reply. Start reading at run-turn.ts.
 *
 *   run-turn.ts      the loop itself, in 5 numbered steps
 *   types.ts         input, limits, outcomes, result
 *   turn-context.ts  the per-turn context message (Dubai time, lead so far)
 *   run-tool.ts      one tool call; never throws; spots tool misuse
 *   auto-handoff.ts  hand off to a human after repeated tool misuse
 *   tool-defs.ts     a prompt version's tools as the model sees them (name, description, JSON Schema)
 *   usage.ts         token totals for the turn
 */
export { runAgentTurn } from "@/agent/loop/run-turn";
export { toolDefsFor, toToolDef } from "@/agent/loop/tool-defs";
export {
  DEFAULT_LIMITS,
  type AgentTurnInput,
  type AgentTurnResult,
  type GuardEvent,
  type LoopLimits,
  type ToolLogEntry,
  type TurnOutcome,
} from "@/agent/loop/types";
