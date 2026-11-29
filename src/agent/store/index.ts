/**
 * Where the agent keeps things: the database client and the saved conversation.
 *
 *   db.ts            one database client per process (no migrations here, ADR 0004)
 *   config.ts        DATABASE_URL, validated
 *   conversation.ts  load / append a lead's messages, read per-turn facts (tokens, cost, trace id)
 *   errors.ts        "database not set up yet" detection for the app
 */
export { getDb } from "@/agent/store/db";
export {
  appendMessages,
  loadConversation,
  loadTurnMeta,
  type TurnMeta,
} from "@/agent/store/conversation";
export { DATABASE_NOT_READY_MESSAGE, isDatabaseNotReady } from "@/agent/store/errors";
