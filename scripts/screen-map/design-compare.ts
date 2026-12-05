// Compares the controls of an approved HTML mockup with those of the built screen.
import type { Control } from './aria.ts';

export interface LevelDiff {
  name: string;
  mockup: number | undefined;
  screen: number | undefined;
}

export interface Gaps {
  /** In the mockup, not on the screen. */
  missing: Control[];
  /** On the screen, not in the mockup. */
  extra: Control[];
  /** Same heading name, different level. */
  levelDiffs: LevelDiff[];
}

function take(list: Control[], role: string, name: string): Control | undefined {
  const at = list.findIndex((c) => c.role === role && c.name === name);
  return at < 0 ? undefined : list.splice(at, 1)[0];
}

/** Matches by role and name, ignoring order; each control matches at most one counterpart. */
export function compareControls(mockup: readonly Control[], screen: readonly Control[]): Gaps {
  const rest = [...screen];
  const missing: Control[] = [];
  const levelDiffs: LevelDiff[] = [];
  for (const m of mockup) {
    const s = take(rest, m.role, m.name);
    if (!s) missing.push(m);
    else if (m.role === 'heading' && m.level !== s.level) {
      levelDiffs.push({ name: m.name, mockup: m.level, screen: s.level });
    }
  }
  return { missing, extra: rest, levelDiffs };
}

/** Whether a device's comparison found nothing. */
export function isClean(gaps: Gaps): boolean {
  return !gaps.missing.length && !gaps.extra.length && !gaps.levelDiffs.length;
}
