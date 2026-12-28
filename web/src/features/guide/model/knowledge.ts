// The added knowledge of a guide step, read by its shape (issue #540): who signs and in what
// order, the same by amount, a list, or a remark. The words are the source's own; only what the
// Excel file says about its own buttons ("press yes") is left out, because here the button itself
// is on the screen. The full list of a process ("כל השלבים ברשימה") keeps the text untouched.

export interface Tier {
  readonly label: string;
  readonly people: readonly string[];
}

export type Knowledge =
  | { readonly kind: 'tiers'; readonly tiers: readonly Tier[] }
  | { readonly kind: 'signers'; readonly people: readonly string[]; readonly ordered: boolean }
  | { readonly kind: 'list'; readonly title: string; readonly items: readonly string[] }
  | { readonly kind: 'text'; readonly title: string; readonly text: string };

const PRESS_YES = /[^.\n]*לחץ (?:על )?כן[^.\n]*\.?/g;
/** What stands under this line repeats the text for another button of the Excel file. */
const NEXT_BUTTON = '---';
const TIER = /^:.*ש''ח/;
const TWO_SIGNERS = /^סבב חתימות על .+? של (מנהל .+?) ו(מנהל .+?):?$/;
const LETTER = /^[א-ת]\s?\.\s*/;
const SIGNING = /סבב ?ה?חתימות/;
const EXAMPLE = 'כגון';
const TIP = 'טוב לדעת';

/** Spaces, commas and thousands as people write them. No word changes. */
export function tidy(text: string): string {
  return text
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+,/g, ',')
    .replace(/,(?=[^\s\d])/g, ', ')
    .replace(/''/g, '"')
    .replace(/\b(\d{2,3})(\d{3})\b/g, '$1,$2')
    .replace(/ {2,}/g, ' ')
    .trim();
}

const linesOf = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
const withoutColon = (line: string) => tidy(line.replace(/:$/, ''));
const item = (line: string) => tidy(line.replace(LETTER, '').replace(/^:\s*/, ''));

function peopleIn(line: string): string[] {
  return tidy(line)
    .split(/,\s*|\s+(?=מנהל\/ס)/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function tiersIn(lines: readonly string[]): Tier[] {
  return lines.flatMap((line, at) => {
    if (!TIER.test(line)) return [];
    const label = tidy(line.slice(1).replace(/,?\s*חתימות/, ''));
    return [{ label, people: peopleIn(lines[at + 1] ?? '') }];
  });
}

function remark(head: string, rest: readonly string[]): Knowledge {
  const text = rest.map(item).join(' ');
  if (head.startsWith(EXAMPLE)) return { kind: 'text', title: 'לדוגמה', text };
  if (rest.length > 0 && head.endsWith(':')) {
    return { kind: 'text', title: withoutColon(head), text };
  }
  return { kind: 'text', title: TIP, text: withoutColon([head, ...rest].join('\n')) };
}

function byShape(head: string, rest: readonly string[]): Knowledge {
  const [, one, other] = (rest.length === 0 ? TWO_SIGNERS.exec(head) : null) ?? [];
  if (one && other) return { kind: 'signers', people: [one, other], ordered: false };
  if (SIGNING.test(head) && rest.length > 0) {
    return { kind: 'signers', people: rest.map(item), ordered: true };
  }
  const listed = head.endsWith(':') || rest.every((line) => LETTER.test(line));
  if (rest.length > 1 && listed) {
    return { kind: 'list', title: withoutColon(head), items: rest.map(item) };
  }
  return remark(head, rest);
}

export function knowledgeOf(popup: string | null): Knowledge | null {
  const [own = ''] = (popup ?? '').replace(PRESS_YES, '').split(NEXT_BUTTON);
  const lines = linesOf(own);
  const tiers = tiersIn(lines);
  if (tiers.length > 0) return { kind: 'tiers', tiers };
  const [head, ...rest] = lines;
  return head === undefined ? null : byShape(head, rest);
}

export interface StepText {
  readonly head: string;
  readonly more: string;
  readonly list: Knowledge | null;
}

const NO_HEAD = 'מה עושים בשלב הזה?';

/** The text of a step: one line as the heading, and the lettered lines as a list of their own. */
export function stepText(body: string): StepText {
  const lines = linesOf(body);
  const listed = lines.filter((line) => LETTER.test(line));
  if (listed.length < 2) {
    const [head = '', ...more] = lines.map(tidy);
    return { head, more: more.join('\n'), list: null };
  }
  const others = lines.filter((line) => !LETTER.test(line));
  const [first = NO_HEAD, ...more] = others;
  const head = tidy(first.replace(/\s*[:-]$/, ''));
  const items = listed.map(item);
  const list: Knowledge = SIGNING.test(first)
    ? { kind: 'signers', people: items, ordered: true }
    : { kind: 'list', title: '', items };
  return { head, more: more.map(tidy).join('\n'), list };
}
