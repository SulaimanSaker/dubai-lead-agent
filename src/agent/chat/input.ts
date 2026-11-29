import { z } from "zod";

/** What the API route may send. Validated here, so every caller gets the same rules. */
export const buyerMessageSchema = z.object({
  leadId: z.uuid().optional().describe("Omit to start a new conversation."),
  message: z.string().trim().min(1, "Message is empty.").max(2000, "Message is too long."),
});

export type BuyerMessage = z.input<typeof buyerMessageSchema>;
