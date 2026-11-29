/**
 * Leads as people see them: the agent view (all leads, one lead) and the buyer's chat page.
 *
 *   score.ts  score (0–100, hot/warm/cold) and a one-line summary, from the saved fields
 *   views.ts  the data each page gets (fields, viewings, transcript, per-turn facts)
 */
export { scoreLead, summarizeLead, type ScoreLabel } from "@/agent/leads/score";
export {
  getChatView,
  getLeadDetail,
  getLeadView,
  listLeads,
  type LeadDetail,
  type LeadView,
  type TranscriptEntry,
} from "@/agent/leads/views";
