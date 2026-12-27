// The order a process is read in (issue #496). The Excel tool draws each process as a chart, so
// its steps form a graph. The guide lists them depth first from the starting shapes, so each
// branch (an amount tier, a yes or a no) reads as one run, and says where a step continues when
// its next step is not the one listed after it.
import type { GuideProcess, GuideStep } from '../api/guide.ts';

export interface Move {
  readonly to: number;
  readonly verified: boolean;
}

export interface FlowItem {
  readonly step: GuideStep;
  /** The number shown on the card; headings, notes and the entry have none. */
  readonly number: number | null;
  /** Where to go next, when it is not simply the following card. */
  readonly jumps: readonly Move[];
}

const UNNUMBERED = new Set(['title', 'note', 'entry']);

function byReading(a: GuideStep, b: GuideStep): number {
  return a.row - b.row || a.col - b.col;
}

function outgoing(process: GuideProcess): Map<number, Move[]> {
  const moves = new Map<number, Move[]>();
  for (const t of process.transitions) {
    if (t.from === null || t.to === null) continue;
    const list = moves.get(t.from) ?? [];
    list.push({ to: t.to, verified: t.verification !== 'unverified' });
    moves.set(t.from, list);
  }
  return moves;
}

/** Steps depth first from the shapes nothing points to, then any step not reached. */
export function readingOrder(process: GuideProcess): GuideStep[] {
  const steps = [...process.steps].sort(byReading);
  const byId = new Map(steps.map((s) => [s.id, s]));
  const moves = outgoing(process);
  const targets = new Set([...moves.values()].flat().map((m) => m.to));
  const seen = new Set<number>();
  const order: GuideStep[] = [];
  const visit = (start: GuideStep) => {
    const stack = [start];
    for (let step = stack.pop(); step; step = stack.pop()) {
      if (seen.has(step.id)) continue;
      seen.add(step.id);
      order.push(step);
      const next = (moves.get(step.id) ?? []).map((m) => byId.get(m.to));
      stack.push(...(next.filter(Boolean) as GuideStep[]).sort(byReading).reverse());
    }
  };
  for (const root of steps.filter((s) => !targets.has(s.id))) visit(root);
  for (const step of steps) visit(step);
  return order;
}

export function flow(process: GuideProcess): FlowItem[] {
  const order = readingOrder(process);
  const moves = outgoing(process);
  let count = 0;
  return order.map((step, index) => {
    const next = moves.get(step.id) ?? [];
    const following = order[index + 1]?.id;
    const [only] = next;
    const simple =
      next.length === 1 && only !== undefined && only.to === following && only.verified;
    return {
      step,
      number: UNNUMBERED.has(step.kind) ? null : ++count,
      jumps: simple ? [] : next,
    };
  });
}
