/**
 * The answer format "מנש" writes (supabase/functions/_shared/assistant/messages.ts, FORMAT_RULES):
 * plain lines, `**bold**`, `- ` list items, `[name](#/path)` links, one supplier link per line, and
 * `» ` follow-up questions. Anything else stays plain text: the answer is never read as HTML.
 */
export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'link'; href: string; label: string };

export interface SupplierRef {
  id: string;
  label: string;
}

export type Block =
  | { kind: 'paragraph'; inlines: Inline[] }
  | { kind: 'list'; items: Inline[][] }
  | { kind: 'suppliers'; suppliers: SupplierRef[] };

export interface Answer {
  blocks: Block[];
  followUps: string[];
}

/** In-site paths only (the hash router's `#/...`); a link to any other host stays plain text. */
const PATH = String.raw`#\/(?:[\w\-./?=&%]*[\w\-/=&%])?`;
const INLINE = new RegExp(
  String.raw`\[([^\]\n]+)\]\((${PATH})\)|\*\*([^*\n]+)\*\*|(${PATH})`,
  'gu',
);
const UUID = String.raw`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`;
const SUPPLIER_LINE = new RegExp(
  String.raw`^(?:\[([^\]\n]+)\]\()?#\/supplier\/(${UUID})\)?[.,:;]?$`,
  'iu',
);
const ITEM = /^[-*•]\s+/u;
const FOLLOW_UP = /^(?:»|>>)\s*/u;

/** Names for a bare path the model wrote despite the format; anything else is "the page". */
const PAGE_NAMES: Readonly<Record<string, string>> = {
  '#/': 'דף הבית',
  '#/catalog': 'איתור ספקים',
  '#/engagement': 'בקשת התקשרות',
  '#/route-check': 'בדיקת מסלול',
  '#/thresholds': 'סכומי הסף',
  '#/admin': 'ניהול',
};
const SUPPLIER_PAGE = 'דף הספק';
const SOME_PAGE = 'לעמוד באתר';

function bareLabel(href: string): string {
  if (href.startsWith('#/supplier/')) return SUPPLIER_PAGE;
  return PAGE_NAMES[href] ?? SOME_PAGE;
}

export function inlines(line: string): Inline[] {
  const parts: Inline[] = [];
  let last = 0;
  for (const match of line.matchAll(INLINE)) {
    if (match.index > last) parts.push({ kind: 'text', text: line.slice(last, match.index) });
    const [, label, href, strong, bare] = match;
    if (strong !== undefined) parts.push({ kind: 'strong', text: strong });
    else if (href !== undefined) parts.push({ kind: 'link', href, label: label ?? href });
    else if (bare !== undefined) parts.push({ kind: 'link', href: bare, label: bareLabel(bare) });
    last = match.index + match[0].length;
  }
  if (last < line.length) parts.push({ kind: 'text', text: line.slice(last) });
  return parts;
}

function supplierOf(line: string): SupplierRef | null {
  const match = SUPPLIER_LINE.exec(line.replace(ITEM, '').replaceAll('**', ''));
  if (!match?.[2]) return null;
  return { id: match[2].toLowerCase(), label: match[1] ?? SUPPLIER_PAGE };
}

/** Adds a line to the answer, joining it to the block before it when they are the same kind. */
function add(answer: Answer, line: string, afterBlank: boolean): void {
  const previous = afterBlank ? undefined : answer.blocks.at(-1);
  const supplier = supplierOf(line);
  // Supplier lines stay one group even with blank lines between them.
  const group = answer.blocks.at(-1);
  if (supplier) {
    if (group?.kind === 'suppliers') group.suppliers.push(supplier);
    else answer.blocks.push({ kind: 'suppliers', suppliers: [supplier] });
  } else if (ITEM.test(line)) {
    const item = inlines(line.replace(ITEM, ''));
    if (previous?.kind === 'list') previous.items.push(item);
    else answer.blocks.push({ kind: 'list', items: [item] });
  } else if (previous?.kind === 'paragraph') {
    previous.inlines.push({ kind: 'text', text: '\n' }, ...inlines(line));
  } else {
    answer.blocks.push({ kind: 'paragraph', inlines: inlines(line) });
  }
}

/** Reads an answer into blocks and follow-up questions. Backticks around paths are dropped. */
export function readAnswer(text: string): Answer {
  const answer: Answer = { blocks: [], followUps: [] };
  let afterBlank = false;
  for (const raw of text.replaceAll('`', '').split('\n')) {
    const line = raw.trim();
    if (line === '') {
      afterBlank = true;
    } else if (FOLLOW_UP.test(line)) {
      answer.followUps.push(line.replace(FOLLOW_UP, ''));
    } else {
      add(answer, line, afterBlank);
      afterBlank = false;
    }
  }
  return answer;
}
