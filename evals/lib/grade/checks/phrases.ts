/** Phrase matching shared by must-say and must-not-say, so both read a reply the same way. */

/**
 * Lower case; Arabic-Indic digits and ٪ as ASCII; no thousands separators; no space before "%". So
 * "AED 89,000" = "aed 89000", and "٤٪" = "4 %" = "4%".
 */
export function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٪/g, "%")
    .replace(/(?<=\d)[,٬](?=\d)/g, "")
    .replace(/(?<=\d)\s+%/g, "%");
}

/**
 * "89,000" matches "AED 89000" but not "189,000" or "89,0001", and "4%" doesn't match "14%" or "0.4%": a number
 * never matches inside a longer one (a decimal point counts as part of the number).
 */
export function phrasePattern(phrase: string): RegExp {
  const text = normalizePhrase(phrase);
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = /^\d/.test(text) ? String.raw`(?<!\d[.,٫]?)` : "";
  const after = /\d$/.test(text) ? String.raw`(?!\d)` : "";
  return new RegExp(before + escaped + after);
}
