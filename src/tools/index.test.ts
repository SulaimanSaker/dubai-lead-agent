import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb } from "@/db/test-db";
import { ALL_TOOLS, TOOLS_BY_NAME, type UntrustedText } from "@/tools";
import { plantInAllListings, SAMPLE_INPUTS, SAMPLE_NOW } from "@/tools/lib/tool-samples";

/**
 * Contract for every tool, checked automatically: if someone adds a tool that breaks these rules,
 * this test fails before the model ever sees it.
 */
describe("tool registry", () => {
  it("has unique snake_case names", () => {
    const names = ALL_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(TOOLS_BY_NAME.size).toBe(ALL_TOOLS.length);
  });

  it.each(ALL_TOOLS.map((t) => [t.name, t] as const))(
    "%s has a useful description and a JSON Schema the model can read",
    (_name, tool) => {
      expect(tool.description.length).toBeGreaterThan(40);

      const schema = z.toJSONSchema(tool.inputSchema, { io: "input" }) as {
        type?: string;
        properties?: Record<string, { description?: string }>;
      };
      expect(schema.type).toBe("object");
      // Every input field must explain itself: the model only sees names and descriptions.
      for (const [field, property] of Object.entries(schema.properties ?? {})) {
        expect(property.description, `${tool.name}.${field} needs .describe()`).toBeTruthy();
      }
    },
  );
});

/**
 * Listing text written by outsiders reaches the model only through fields a tool declares in `untrustedText`,
 * because only those are filtered (src/agent/loop/untrusted-results.ts, plan
 * 2026-11-29-untrusted-fields-per-tool.md). A marker is planted in every listing's free text and every tool runs
 * with its sample input (`src/tools/lib/tool-samples.ts`). A new tool needs a sample, so it can't skip the check.
 * That the filter really removes the declared text is tested in src/agent/loop/untrusted-results.tools.test.ts.
 */
describe("tool registry: listing text only in declared fields", () => {
  const MARK = "PLANTED-MARKER-7Q";

  /** Every path in `value` whose string contains `needle`: "listing.title", "listings[].title", "message". */
  function pathsWith(value: unknown, needle: string, path = ""): string[] {
    if (typeof value === "string") return value.includes(needle) ? [path] : [];
    if (Array.isArray(value)) return value.flatMap((item) => pathsWith(item, needle, `${path}[]`));
    if (typeof value === "object" && value !== null) {
      return Object.entries(value).flatMap(([key, item]) =>
        pathsWith(item, needle, path ? `${path}.${key}` : key),
      );
    }
    return [];
  }

  /** The result paths a declaration covers: "listing.title", "listings[].title", "message". */
  function declaredPaths(spec: UntrustedText | undefined): string[] {
    if (!spec) return [];
    const base = spec.at === "listings" ? "listings[]" : "listing";
    return [...spec.fields.map((field) => `${base}.${field}`), ...(spec.repeatedIn ?? [])];
  }
  /** "listing.features[]" is covered by "listing.features". */
  const covers = (declared: string, found: string) =>
    found === declared || found === `${declared}[]`;

  it("has a sample input for every tool, and only for tools that exist", () => {
    expect(Object.keys(SAMPLE_INPUTS).sort()).toEqual(ALL_TOOLS.map((t) => t.name).sort());
  });

  it.each(ALL_TOOLS.map((t) => [t.name, t] as const))(
    "%s returns listing text only in the fields it declares",
    async (name, tool) => {
      const db = await createTestDb();
      await plantInAllListings(db, MARK);
      const result = await tool.execute(SAMPLE_INPUTS[name], {
        db,
        leadId: "lead-1",
        now: SAMPLE_NOW,
      });
      expect(result, `${name}'s sample input must succeed`).toMatchObject({ ok: true });

      const found = pathsWith(result, MARK);
      const declared = declaredPaths(tool.untrustedText);
      const leaks = found.filter((path) => !declared.some((d) => covers(d, path)));
      expect(leaks, `${name} returns listing text it doesn't declare in untrustedText`).toEqual([]);

      // A declared field that never carries listing text is stale (renamed?), and filters nothing.
      const stale = declared.filter((d) => !found.some((path) => covers(d, path)));
      expect(stale, `${name} declares fields its result doesn't have`).toEqual([]);
    },
  );
});
