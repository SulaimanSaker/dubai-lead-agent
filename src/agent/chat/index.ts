/**
 * The entry point for one buyer message. Start reading at handle-message.ts.
 *
 *   handle-message.ts  create the lead, load the chat, run the loop (traced), save the turn, return the reply
 *   one-at-a-time.ts   messages for the same lead never run at the same time
 *   input.ts           what a caller may send (Zod)
 */
export { buyerMessageSchema, type BuyerMessage } from "@/agent/chat/input";
export { handleBuyerMessage, type ChatDeps, type ChatResponse } from "@/agent/chat/handle-message";
