import { bookViewing } from "@/tools/book-viewing";
import { getAvailableSlots } from "@/tools/get-available-slots";
import { getListing } from "@/tools/get-listing";
import { handoffToHuman } from "@/tools/handoff-to-human";
import { searchKnowledge } from "@/tools/search-knowledge";
import { searchListings } from "@/tools/search-listings";
import type { AgentTool } from "@/tools/types";
import { updateLead } from "@/tools/update-lead";

export type { AgentTool, ToolContext, ToolError, UntrustedText } from "@/tools/types";
export {
  bookViewing,
  getAvailableSlots,
  getListing,
  handoffToHuman,
  searchKnowledge,
  searchListings,
  updateLead,
};

/**
 * Every tool that exists. Which ones the model sees, and may run, is part of the prompt version
 * (`PromptVersion.tools` in src/agent/prompts), so adding a tool here changes no released version.
 */
export const ALL_TOOLS: readonly AgentTool[] = [
  searchListings,
  getListing,
  updateLead,
  getAvailableSlots,
  bookViewing,
  handoffToHuman,
  searchKnowledge,
];

export const TOOLS_BY_NAME: ReadonlyMap<string, AgentTool> = new Map(
  ALL_TOOLS.map((tool) => [tool.name, tool]),
);
