// The procurement guide ("חשבות בקליק", issue #496) as two read tools: find the process a
// question is about, then read its steps. The answer names what was not verified, so the
// assistant can say so (Menash, 27.12.2026: everything is shown, unverified content is marked).
import type { Covers } from './coverage.ts';
import type { ToolDefinition } from './tools.ts';
import type { ReadRequest } from './tools-read.ts';

export const GUIDE_COVERS: Covers = {
  guide_search: { rpc: [], api: ['guide/search'] },
  guide_process: { rpc: [], api: ['guide/process'] },
};

export const GUIDE_SOURCE =
  'מקור: "הכלי המחשובי" של החשבות, גרסת 19.3.2023. הסכומים והקישורים לא נבדקו מול המצב היום.';

export const GUIDE_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'guide_search',
    description:
      'Searches the procurement and payment guide of the treasury (processes such as payment, ' +
      'price quotes, sole supplier, new supplier, expert consultant) by Hebrew words. Returns ' +
      'up to 5 processes {process_id, title, page, steps} with matching step texts. Use short ' +
      'key words from the question, such as "תשלום" or "ספק יחיד".',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'guide_process',
    description:
      'Returns one process of the guide by process_id: its steps in order {n, kind, text, ' +
      'responsible, explanation, links, next, unverified}, the source note and the page. Answer ' +
      'from these steps only, name who is responsible, and say when a step or amount is ' +
      'unverified.',
    input_schema: {
      type: 'object',
      properties: { process_id: { type: 'integer' } },
      required: ['process_id'],
    },
  },
];

interface Step {
  id: number;
  row: number;
  col: number;
  kind: string;
  body: string;
  party_id: number | null;
  popup: string | null;
  has_amount: boolean;
  verification: string;
}
interface Process {
  id: number;
  title: string;
  subtitle: string | null;
  parties: { id: number; name: string }[];
  steps: Step[];
  transitions: { from: number | null; to: number | null; verification: string }[];
  links: { step_id: number; kind: string; url: string | null; process_id: number | null }[];
}
interface Found {
  id: number;
  title: string;
  steps: { body: string }[];
}

export const guidePage = (id: number) => `#/guide/process/${String(id)}`;

function shapeSearch(data: unknown) {
  return {
    processes: (data as Found[]).map((p) => ({
      process_id: p.id,
      title: p.title,
      page: guidePage(p.id),
      steps: p.steps.map((s) => s.body),
    })),
  };
}

function marks(step: Step, unverifiedMoves: boolean): string[] {
  const out: string[] = [];
  if (step.verification === 'unverified') out.push('השלב לא אומת');
  if (step.has_amount) out.push('הסכום מ-2023 ולא אומת');
  if (unverifiedMoves) out.push('חיבור לשלב הבא לא אומת');
  return out;
}

function linkText(link: Process['links'][number]): string {
  if (link.kind === 'process') return `תהליך המשך: process_id ${String(link.process_id)}`;
  return `${link.kind}: ${link.url ?? ''}`;
}

/** Steps in chart order, numbered, each with the numbers of the steps that follow it. */
export function shapeProcess(data: unknown) {
  const process = data as Process;
  const steps = [...process.steps].sort((a, b) => a.row - b.row || a.col - b.col);
  const number = new Map(steps.map((s, i) => [s.id, i + 1]));
  const party = new Map(process.parties.map((p) => [p.id, p.name]));
  return {
    title: process.title,
    subtitle: process.subtitle,
    page: guidePage(process.id),
    source: GUIDE_SOURCE,
    steps: steps.map((step) => {
      const out = process.transitions.filter((t) => t.from === step.id && t.to !== null);
      const unverified = out.some((t) => t.verification === 'unverified');
      return {
        n: number.get(step.id),
        kind: step.kind,
        text: step.body,
        responsible: step.party_id === null ? null : (party.get(step.party_id) ?? null),
        explanation: step.popup,
        links: process.links.filter((l) => l.step_id === step.id).map(linkText),
        next: out.map((t) => number.get(t.to ?? 0)).filter((n) => n !== undefined),
        unverified: marks(step, unverified),
      };
    }),
  };
}

export interface GuideRequest extends ReadRequest {
  readonly shape: (data: unknown) => unknown;
}

/** The request of a guide tool, or null for another tool or invalid input. */
export function planGuide(name: string, input: Record<string, unknown>): GuideRequest | null {
  const { query, process_id: id } = input;
  if (name === 'guide_search' && typeof query === 'string') {
    const text = query.trim().slice(0, 200);
    if (text.length < 2) return null;
    return { path: 'guide/search', body: { query: text }, api: true, shape: shapeSearch };
  }
  if (name === 'guide_process' && typeof id === 'number' && Number.isInteger(id) && id >= 1) {
    return { path: 'guide/process', body: { id }, api: true, shape: shapeProcess };
  }
  return null;
}
