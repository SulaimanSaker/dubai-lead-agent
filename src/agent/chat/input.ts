import { z } from "zod";
import { stripHiddenChars } from "@/agent/guards";

/** What the API route may send. Validated here, so every caller gets the same rules. */
export const buyerMessageSchema = z.object({
  leadId: z.uuid().optional().describe("Omit to start a new conversation."),
  message: z
    .string()
    .trim()
    // Empty, or only hidden characters (they are stripped before the agent reads the message): nothing to answer.
    .refine((text) => stripHiddenChars(text).clean.trim() !== "", "Message is empty.")
    .refine((text) => text.length <= 2000, "Message is too long."),
});

export type BuyerMessage = z.input<typeof buyerMessageSchema>;
