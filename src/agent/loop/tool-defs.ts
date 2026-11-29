import { z } from "zod";
import type { LlmToolDef } from "@/agent/llm";
import type { AgentTool } from "@/tools";

/** One tool as the model sees it: name, description and the JSON Schema of its input. */
export function toToolDef(tool: AgentTool): LlmToolDef {
  // `io: "input"` describes what the model may SEND (before Zod defaults/coercion), not what `run` gets.
  const schema: Record<string, unknown> = z.toJSONSchema(tool.inputSchema, { io: "input" });
  delete schema.$schema; // the "$schema" URL is noise for the model
  return {
    name: tool.name,
    description: tool.description,
    jsonSchema: { ...schema, type: "object" },
  };
}

const cache = new WeakMap<readonly AgentTool[], readonly LlmToolDef[]>();

/**
 * A prompt version's tools as the model sees them, in the version's order (a stable list keeps the prompt cache
 * valid). Built once per list.
 */
export function toolDefsFor(tools: readonly AgentTool[]): readonly LlmToolDef[] {
  let defs = cache.get(tools);
  if (!defs) {
    defs = tools.map(toToolDef);
    cache.set(tools, defs);
  }
  return defs;
}
