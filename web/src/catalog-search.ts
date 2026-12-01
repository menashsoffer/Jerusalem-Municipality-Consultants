export function normalize(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('he')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The fewest digits that search the stored numbers; fewer would match almost everyone. */
export const MIN_IDENTIFIER_DIGITS = 4;

// An optional label before the number: ח.פ., ח"פ, חפ, ע.ר., ע"ר, ע.מ., עוסק מורשה, מספר.
const LABEL = /^(?:ח\W?פ|ע\W?ר|ע\W?מ|עוסק\s+מורשה|מספר)\W*/u;

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '').replace(/^0+/, '');
}

/**
 * The digits of a query that is a company, nonprofit or VAT dealer number, whole or partial:
 * "51-234567-8", "ח.פ. 512345678" or "0580012345" (leading zeros are dropped). Null for any
 * other text, so that a name with a number in it is still searched by name only.
 */
export function identifierDigits(query: string): string | null {
  const text = query.trim().replace(LABEL, '');
  if (!/^[\d\s\-–./]+$/u.test(text)) return null;
  const digits = digitsOnly(text);
  return digits.length >= MIN_IDENTIFIER_DIGITS ? digits : null;
}

/** True when one of the stored numbers contains the digits, ignoring its leading zeros. */
export function identifierMatches(identifiers: string[], digits: string | null): boolean {
  return digits !== null && identifiers.some((value) => digitsOnly(value).includes(digits));
}

/** True when one of the stored numbers starts with the digits, ignoring its leading zeros. */
export function identifierStartsWith(identifiers: string[], digits: string | null): boolean {
  return digits !== null && identifiers.some((value) => digitsOnly(value).startsWith(digits));
}
