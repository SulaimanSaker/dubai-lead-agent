/** What the agent pages and the buyer's chat page show about a lead. */
import { asc, desc, eq } from "drizzle-orm";
import { scoreLead, summarizeLead, type ScoreLabel } from "@/agent/leads/score";
import { loadConversation, loadTurnMeta } from "@/agent/store";
import type { Db } from "@/db/client";
import { leads, listings, viewings, type Lead } from "@/db/schema";
import { formatSlot } from "@/tools/lib/calendar";
import { missingLeadFields } from "@/tools/lib/leads";

export interface TranscriptEntry {
  role: "buyer" | "agent";
  text: string;
  /** Tools the agent used before this reply, e.g. ["update_lead", "search_listings"]. */
  toolsUsed: string[];
}

export interface LeadView {
  id: string;
  status: Lead["status"];
  fields: Pick<Lead, "purpose" | "areas" | "beds" | "budgetAed" | "timeline" | "financing">;
  missing: string[];
  score: { value: number; label: ScoreLabel };
  summary: string;
  handoff: { reason: Lead["handoffReason"]; summary: string | null } | null;
  viewings: { listingId: string; title: string; label: string; status: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface LeadDetail extends LeadView {
  transcript: TranscriptEntry[];
  turns: { createdAt: string; meta: Record<string, unknown> }[];
}

/** Viewings grouped by lead. One query for one lead or for all of them (no query per lead). */
async function loadViewings(db: Db, leadId?: string) {
  const rows = await db
    .select({
      leadId: viewings.leadId,
      listingId: viewings.listingId,
      title: listings.title,
      startsAt: viewings.startsAt,
      status: viewings.status,
    })
    .from(viewings)
    .innerJoin(listings, eq(viewings.listingId, listings.id))
    .where(leadId === undefined ? undefined : eq(viewings.leadId, leadId))
    .orderBy(asc(viewings.startsAt));
  const byLead = new Map<string, LeadView["viewings"]>();
  for (const row of rows) {
    const list = byLead.get(row.leadId) ?? [];
    list.push({
      listingId: row.listingId,
      title: row.title,
      label: formatSlot(new Date(row.startsAt)).label,
      status: row.status,
    });
    byLead.set(row.leadId, list);
  }
  return byLead;
}

function toView(lead: Lead, leadViewings: LeadView["viewings"]): LeadView {
  const booked = leadViewings.filter((v) => v.status === "booked").length;
  return {
    id: lead.id,
    status: lead.status,
    fields: {
      purpose: lead.purpose,
      areas: lead.areas,
      beds: lead.beds,
      budgetAed: lead.budgetAed,
      timeline: lead.timeline,
      financing: lead.financing,
    },
    missing: missingLeadFields(lead),
    score: scoreLead(lead, booked),
    summary: summarizeLead(lead, booked),
    handoff:
      lead.status === "handed_off"
        ? { reason: lead.handoffReason, summary: lead.handoffSummary }
        : null,
    viewings: leadViewings,
    createdAt: lead.createdAt,
    updatedAt: lead.updatedAt,
  };
}

export async function getLeadView(db: Db, leadId: string): Promise<LeadView | null> {
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
  if (!lead) return null;
  return toView(lead, (await loadViewings(db, leadId)).get(leadId) ?? []);
}

/** Lead details for the agent view: the lead plus a readable transcript and per-turn facts. */
export async function getLeadDetail(db: Db, leadId: string): Promise<LeadDetail | null> {
  const view = await getLeadView(db, leadId);
  if (!view) return null;
  const transcript = await loadTranscript(db, leadId);
  const turns = (await loadTurnMeta(db, leadId)).map((row) => ({
    createdAt: row.createdAt,
    meta: row.meta ?? {},
  }));
  return { ...view, transcript, turns };
}

/**
 * What the buyer's chat page may see: the bubbles and the lead summary. No tool names or model data
 * (those are for the agent view only).
 */
export async function getChatView(
  db: Db,
  leadId: string,
): Promise<{ lead: LeadView; messages: { role: "buyer" | "agent"; text: string }[] } | null> {
  const lead = await getLeadView(db, leadId);
  if (!lead) return null;
  const messages = (await loadTranscript(db, leadId)).map(({ role, text }) => ({ role, text }));
  return { lead, messages };
}

/** Buyer messages and final agent replies, with the tools the agent used before each reply. */
async function loadTranscript(db: Db, leadId: string): Promise<TranscriptEntry[]> {
  const transcript: TranscriptEntry[] = [];
  let toolsUsed: string[] = [];
  for (const message of await loadConversation(db, leadId)) {
    if (message.role === "user") {
      transcript.push({ role: "buyer", text: message.text, toolsUsed: [] });
    }
    if (message.role === "assistant") {
      toolsUsed.push(...message.toolCalls.map((call) => call.name));
      if (message.toolCalls.length === 0) {
        transcript.push({ role: "agent", text: message.text, toolsUsed });
        toolsUsed = [];
      }
    }
  }
  return transcript;
}

/** All leads, most recently active first. */
export async function listLeads(db: Db): Promise<LeadView[]> {
  const [rows, viewingsByLead] = await Promise.all([
    db.select().from(leads).orderBy(desc(leads.updatedAt)),
    loadViewings(db),
  ]);
  return rows.map((lead) => toView(lead, viewingsByLead.get(lead.id) ?? []));
}
