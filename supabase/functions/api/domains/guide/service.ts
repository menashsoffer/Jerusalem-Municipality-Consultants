import type { Db } from '../../server/db.ts';
import { notFound } from '../../server/errors.ts';
import {
  links,
  matchingSteps,
  menuItems,
  parties,
  processes,
  steps,
  supplierDocuments,
  transitions,
} from './queries.ts';
import type { ProcessInput, SearchInput } from './schemas.ts';

// The procurement guide ("חשבות בקליק", issue #496): the menu, one process, and a word search
// that the assistant uses to find the process a question is about.

export interface Context {
  readonly db: Db;
}

const MAX_WORDS = 6;
const MAX_ROWS = 200;
const MAX_PROCESSES = 5;
const STEPS_PER_PROCESS = 3;

export async function guideIndex({ db }: Context) {
  const [legend, all, menu, documents] = await Promise.all([
    parties(db),
    processes(db),
    menuItems(db),
    supplierDocuments(db),
  ]);
  return {
    parties: legend,
    processes: all.map((p) => ({
      id: p.id,
      title: p.title,
      subtitle: p.subtitle,
      hidden: p.hidden_in_source,
    })),
    menu,
    supplier_documents: documents,
  };
}

export async function guideProcess({ db }: Context, input: ProcessInput) {
  const found = (await processes(db)).find((p) => p.id === input.id);
  if (!found) throw notFound();
  const [stepRows, moves, refs, legend] = await Promise.all([
    steps(db, input.id),
    transitions(db, input.id),
    links(db, input.id),
    parties(db),
  ]);
  const used = new Set(stepRows.map((s) => s.party_id));
  return {
    id: found.id,
    title: found.title,
    subtitle: found.subtitle,
    parties: legend.filter((p) => used.has(p.id)),
    steps: stepRows.map(({ source_row, source_col, ...step }) => ({
      ...step,
      row: source_row,
      col: source_col,
    })),
    transitions: moves.map((t) => ({
      from: t.from_step,
      to: t.to_step,
      verification: t.verification,
    })),
    links: refs.map((l) => ({
      step_id: l.step_id,
      kind: l.kind,
      url: l.url,
      process_id: l.target_process_id,
    })),
  };
}

/** A LIKE pattern that matches the word anywhere, with LIKE's own characters escaped. */
export function wordPattern(word: string): string {
  return `%${word.replace(/[\\%_]/gu, (c) => `\\${c}`)}%`;
}

export function searchWords(query: string): string[] {
  const words = query.split(/\s+/u).filter((word) => word.length >= 2);
  return [...new Set(words)].slice(0, MAX_WORDS);
}

/** Processes whose steps hold words of the query, the best matching step first. */
export async function guideSearch({ db }: Context, input: SearchInput) {
  const words = searchWords(input.query);
  if (words.length === 0) return [];
  const rows = await matchingSteps(db, words.map(wordPattern), MAX_ROWS);
  const found = new Map<
    number,
    { id: number; title: string; steps: { id: number; body: string }[] }
  >();
  for (const row of rows) {
    const entry = found.get(row.process_id) ?? { id: row.process_id, title: row.title, steps: [] };
    if (entry.steps.length < STEPS_PER_PROCESS)
      entry.steps.push({ id: row.step_id, body: row.body });
    found.set(row.process_id, entry);
  }
  return [...found.values()].slice(0, MAX_PROCESSES);
}
