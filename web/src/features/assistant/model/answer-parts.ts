/** A piece of an answer: plain text, or a link to a screen of this site. */
export type AnswerPart = { kind: 'text'; text: string } | { kind: 'link'; href: string };

/**
 * In-site links only: the hash router's `#/...` paths. A link to any other host stays plain
 * text, so an answer can never send the user away from the site.
 */
const SITE_LINK = /#\/[\w\-./?=&%]*[\w\-/=&%]/gu;

/** Splits an answer into text and in-site links. The answer is never parsed as HTML. */
export function answerParts(answer: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let last = 0;
  for (const match of answer.matchAll(SITE_LINK)) {
    const start = match.index;
    if (start > last) parts.push({ kind: 'text', text: answer.slice(last, start) });
    parts.push({ kind: 'link', href: match[0] });
    last = start + match[0].length;
  }
  if (last < answer.length) parts.push({ kind: 'text', text: answer.slice(last) });
  return parts;
}
