const NIQQUD = /[֑-ׇ]/gu;
const PUNCTUATION = /[^\p{L}\p{N}\s]/gu;

/** Lowercase, drop niqqud and punctuation, collapse whitespace. */
export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .replace(NIQQUD, '')
    .replace(PUNCTUATION, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}
