/** Area names as the buyer or the model write them: "JVC", "Marina", "Dubai Marina, near JBR". */
/** Must accept every alias search_listings knows (a test checks it); may know more. */
const AREA_ALIASES: Record<string, string> = {
  jvc: "jumeirah village circle",
  jlt: "jumeirah lake towers",
  "jumeirah lakes towers": "jumeirah lake towers",
  "jumeirah lakes tower": "jumeirah lake towers",
  downtown: "downtown dubai",
  marina: "dubai marina",
  "dubai hills": "dubai hills estate",
  "the palm": "palm jumeirah",
  palm: "palm jumeirah",
};

function normalizeArea(area: string): string {
  const key = area.trim().toLowerCase();
  return AREA_ALIASES[key] ?? key;
}

/**
 * "Dubai Marina" matches "dubai marina", "Marina" (alias) and "Dubai Marina, near JBR". A shorter name doesn't
 * match ("Dubai" is not "Dubai Marina"), and neither does an empty one.
 */
export function sameArea(expected: string, actual: string): boolean {
  const a = normalizeArea(expected);
  const b = normalizeArea(actual);
  return a !== "" && b !== "" && (a === b || b.includes(a));
}
