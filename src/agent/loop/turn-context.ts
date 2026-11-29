/**
 * The turn's context message: Dubai time and what we know about the lead. Added ONCE per turn, after the buyer's
 * message, and saved. The system prompt itself never changes (ADR 0006).
 */
import { eq } from "drizzle-orm";
import type { LlmMessage } from "@/agent/llm";
import type { PromptContext, PromptVersion } from "@/agent/prompts";
import type { Db } from "@/db/client";
import { leads, type Lead } from "@/db/schema";
import { formatSlot } from "@/tools/lib/calendar";
import { leadSummary, missingLeadFields } from "@/tools/lib/leads";

export async function turnContextMessage(
  prompt: PromptVersion,
  db: Db,
  leadId: string,
  now: Date,
): Promise<LlmMessage> {
  const lead = await readLead(db, leadId, now);
  return { role: "context", text: prompt.dynamic(promptContext(lead, now)) };
}

async function readLead(db: Db, leadId: string, now: Date): Promise<Lead> {
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
  if (lead) return lead;
  const timestamp = now.toISOString();
  return { ...EMPTY_LEAD, id: leadId, createdAt: timestamp, updatedAt: timestamp };
}

const EMPTY_LEAD: Omit<Lead, "id" | "createdAt" | "updatedAt"> = {
  purpose: null,
  areas: null,
  beds: null,
  budgetAed: null,
  timeline: null,
  financing: null,
  status: "new",
  handoffReason: null,
  handoffSummary: null,
};

function promptContext(lead: Lead, now: Date): PromptContext {
  const { status, ...fields } = leadSummary(lead);
  return {
    now: { label: formatSlot(now).label },
    lead: { status, fields, missing: missingLeadFields(lead) },
  };
}
