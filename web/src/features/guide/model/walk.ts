// A process as a walk (issue #504): one screen per step, and at every fork the options the Excel
// chart draws. The walk so far is the list of step ids in the address, so the browser's back
// button, a shared link and a reload all land on the same screen.
import type { GuideProcess, GuideStep } from '../api/guide.ts';
import type { Move } from './flow.ts';

export interface Option extends Move {
  readonly step: GuideStep;
}

export interface Walk {
  readonly byId: ReadonlyMap<number, GuideStep>;
  readonly next: ReadonlyMap<number, readonly Move[]>;
  /** Steps no arrow leads to and that lead on: where the walk starts. */
  readonly starts: readonly GuideStep[];
  /** Steps no arrow touches: documents and notes that stand beside the chart. */
  readonly loose: readonly GuideStep[];
  /** Remarks an arrow of a step leads to, by the step's id. They are shown beside it. */
  readonly asides: ReadonlyMap<number, readonly GuideStep[]>;
  /** Steps with a document, a system or another process to open. */
  readonly linked: ReadonlySet<number>;
}

/** How far below a lost arrow end its step is looked for, in sheet rows. */
const LOST_END_ROWS = 10;

const byColumn = (a: GuideStep, b: GuideStep) => a.col - b.col || a.row - b.row;
const byRow = (a: GuideStep, b: GuideStep) => a.row - b.row || a.col - b.col;

type Moves = Map<number, Move[]>;

function addMove(moves: Moves, from: number, move: Move): void {
  const list = moves.get(from);
  if (!list || from === move.to || list.some((m) => m.to === move.to)) return;
  list.push(move);
}

function startsOf(steps: readonly GuideStep[], moves: Moves): GuideStep[] {
  const reached = new Set([...moves.values()].flat().map((m) => m.to));
  return steps.filter((s) => !reached.has(s.id) && (moves.get(s.id) ?? []).length > 0);
}

/**
 * An arrow whose far end was lost in the extraction leads to the nearest start below it, so the
 * option it drew is still offered. The move is marked as not verified.
 */
function joinLostEnds(process: GuideProcess, steps: readonly GuideStep[], moves: Moves): void {
  const [first, ...others] = startsOf(steps, moves).sort(byRow);
  if (!first) return;
  for (const { from, to } of process.transitions) {
    const source = to === null && from !== null ? steps.find((s) => s.id === from) : undefined;
    if (!source) continue;
    const near = others.find((s) => s.row > source.row && s.row - source.row <= LOST_END_ROWS);
    if (near) addMove(moves, source.id, { to: near.id, verified: false });
  }
}

/** How a shape opens that only adds a remark ("in case that", "at the same time"). */
const REMARK = /^(?:במידה ו|במקביל|במצב של)/u;

/**
 * A shape no arrow leaves that only adds a remark is not a choice, so it is taken out of the
 * moves (issue #540). A step's only way on always stays.
 */
function takeAsides(steps: readonly GuideStep[], moves: Moves): Map<number, GuideStep[]> {
  const asides = new Map<number, GuideStep[]>();
  const leaves = steps.filter((s) => (moves.get(s.id) ?? []).length === 0 && REMARK.test(s.body));
  for (const [from, list] of moves) {
    const remarks = leaves.filter((s) => list.some((move) => move.to === s.id));
    if (remarks.length === 0 || remarks.length === list.length) continue;
    asides.set(from, remarks);
    moves.set(
      from,
      list.filter((move) => !remarks.some((s) => s.id === move.to)),
    );
  }
  return asides;
}

export function buildWalk(process: GuideProcess): Walk {
  const { steps } = process;
  const moves: Moves = new Map(steps.map((s) => [s.id, []]));
  for (const { from, to, verification } of process.transitions) {
    if (from === null || to === null) continue;
    addMove(moves, from, { to, verified: verification !== 'unverified' });
  }
  joinLostEnds(process, steps, moves);
  const reached = new Set([...moves.values()].flat().map((m) => m.to));
  const starts = startsOf(steps, moves).sort(byColumn);
  const loose = steps.filter((s) => !reached.has(s.id) && !starts.includes(s)).sort(byRow);
  const linked = new Set(process.links.map((link) => link.step_id));
  const asides = takeAsides(steps, moves);
  const byId = new Map(steps.map((s) => [s.id, s]));
  return { byId, next: moves, starts, loose, asides, linked };
}

/** What can be picked after the path, in the order the chart shows it from the right. */
export function optionsAfter(walk: Walk, path: readonly number[]): Option[] {
  const at = path.at(-1);
  const moves =
    at === undefined
      ? walk.starts.map((s) => ({ to: s.id, verified: true }))
      : (walk.next.get(at) ?? []);
  return moves
    .flatMap((move) => {
      const step = path.includes(move.to) ? undefined : walk.byId.get(move.to);
      return step ? [{ ...move, step }] : [];
    })
    .sort((a, b) => byColumn(a.step, b.step));
}

/** The first screen: the only start, or an empty path where the start itself is picked. */
export function startPath(walk: Walk): number[] {
  const [only, ...others] = walk.starts;
  return only && others.length === 0 ? [only.id] : [];
}

/**
 * The path after picking a step. A picked option that says nothing beyond its own card (no
 * explanation, no links, one verified way on) is not repeated as a screen of its own.
 */
export function pathTo(walk: Walk, path: readonly number[], pick: Option): number[] {
  const { step } = pick;
  const longer = [...path, step.id];
  const forked = optionsAfter(walk, path).length > 1;
  const [only, ...others] = optionsAfter(walk, longer);
  const plain = !step.popup && !walk.linked.has(step.id) && step.kind !== 'signatures';
  return forked && plain && only?.verified && others.length === 0
    ? [...longer, only.step.id]
    : longer;
}

/** Reads the path of an address. Anything the chart does not allow ends it there. */
export function readPath(walk: Walk, text: string | null): number[] {
  const path: number[] = [];
  for (const part of (text ?? '').split('.')) {
    const pick = optionsAfter(walk, path).find((option) => String(option.to) === part);
    if (!pick) break;
    path.push(pick.to);
  }
  return path.length > 0 ? path : startPath(walk);
}

/** The path of the screen before this one: the way back also passes over an unrepeated option. */
export function pathBefore(walk: Walk, path: readonly number[]): number[] {
  const fork = path.slice(0, -2);
  const pick = optionsAfter(walk, fork).find((option) => option.to === path.at(-2));
  const skipped = pick && pathTo(walk, fork, pick).length === path.length;
  return skipped ? fork : path.slice(0, -1);
}

/** The options picked at the forks on the way. The closing shape is not a pick. */
export function picksOf(walk: Walk, path: readonly number[]): GuideStep[] {
  return path.flatMap((id, i) => {
    const step = walk.byId.get(id);
    const forked = optionsAfter(walk, path.slice(0, i)).length > 1;
    return step && forked && step.kind !== 'end' ? [step] : [];
  });
}

/** The path came to the Excel's closing shape, so the process is finished. */
export function isEnd(walk: Walk, path: readonly number[]): boolean {
  const step = walk.byId.get(path.at(-1) ?? 0);
  return step?.kind === 'end' && optionsAfter(walk, path).length === 0;
}
