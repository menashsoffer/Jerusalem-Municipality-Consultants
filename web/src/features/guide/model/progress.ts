// How far a walk has come and how many screens are left (issue #540, Menash 28.12.2026): the line
// on top has one part per screen, and each screen fills one more. A picked option that is not
// repeated as a screen of its own (see pathTo) is not counted.
import { isEnd, optionsAfter, pathTo, startPath, type Walk } from './walk.ts';

type Path = readonly number[];

/** The fewest and the most screens after the current one, by what is still picked on the way. */
export interface Ahead {
  readonly least: number;
  readonly most: number;
}

const NONE: Ahead = { least: 0, most: 0 };

/** The Excel's closing shape is the finish itself, not one more step. */
export function screensAhead(walk: Walk, path: Path): Ahead {
  const ways = optionsAfter(walk, path).map((option) => {
    const next = pathTo(walk, path, option);
    if (isEnd(walk, next)) return NONE;
    const { least, most } = screensAhead(walk, next);
    return { least: least + 1, most: most + 1 };
  });
  if (ways.length === 0) return NONE;
  return {
    least: Math.min(...ways.map((way) => way.least)),
    most: Math.max(...ways.map((way) => way.most)),
  };
}

/** The screens the path went through, the current one included. */
export function screensPassed(walk: Walk, path: Path): number {
  let at = startPath(walk);
  let count = 1;
  while (at.length < path.length) {
    const pick = optionsAfter(walk, at).find((option) => option.to === path[at.length]);
    if (!pick) break;
    at = pathTo(walk, at, pick);
    count += 1;
  }
  return count;
}

/** "עד" when a pick still ahead can make the way shorter. */
export function leftText({ least, most }: Ahead): string {
  if (most === 0) return 'שלב אחרון';
  if (most === 1) return least === most ? 'נשאר עוד שלב אחד' : 'נשאר עד שלב אחד';
  return `נשארו ${least === most ? 'עוד' : 'עד'} ${String(most)} שלבים`;
}
