import type { PromptVersion } from "@/agent/prompts/types";
import { PROMPT_V3 } from "@/agent/prompts/v3";
import { searchKnowledge } from "@/tools";

/**
 * Prompt v4 = v3 + the search_knowledge tool + one rule on how to use it (plan 2026-11-29-knowledge-search.md).
 *
 * Why: buyers ask general questions (DLD fee, Ejari, deposits, off-plan steps) that no v3 tool can answer, so v3
 * can only say it doesn't know or answer from memory. v4 answers them from the agency's fact-checked guide, names
 * the source, and says so when the guide has no answer. It doesn't work out amounts from percentages: the price
 * guard would block a computed amount ("4% of AED 1,200,000"), because no tool returned it.
 *
 * Everything else, including the turn context and the correction note, is v3's.
 */
const stable = PROMPT_V3.stable.replace(
  "- If the buyer asks for legal, visa or mortgage advice, give no advice and offer a human agent.",
  `- General questions about buying or renting in Dubai (fees, Ejari, deposits, rent rules, off-plan steps, mortgage limits, visas): call search_knowledge and answer only with what the returned articles say, naming their source (for example "according to the Dubai Land Department"). Give percentages as written; don't work out amounts from them. If nothing is found, or the articles don't answer the question, say you don't have that information and offer a human agent; hand off only if the buyer accepts.
- If the buyer asks for legal, visa or mortgage advice, give no advice and offer a human agent.`,
);

export const PROMPT_V4: PromptVersion = {
  version: "v4",
  stable,
  dynamic: PROMPT_V3.dynamic,
  priceCorrection: PROMPT_V3.priceCorrection,
  tools: [...PROMPT_V3.tools, searchKnowledge],
};
