// What a screen tells the usage tracker (usage-analytics-spec-he.md 4.1). Both are no-ops
// until the tracker runs; neither sends anything the user typed.

/** The event a wizard dispatches on window when it shows a step, counted from 1. */
export const USAGE_STEP = 'usage-step';

export function reportStep(step: number): void {
  if (typeof dispatchEvent === 'function')
    dispatchEvent(new CustomEvent(USAGE_STEP, { detail: step }));
}

/** The event a screen dispatches on window to record a named action; the detail is the slug. */
export const USAGE_ACTION = 'usage-action';

// Actions reported before the tracker chunk has loaded wait here, so a screen that is the first
// page of a visit (such as the 404 opened from a link) is still counted. Kept short on purpose.
const EARLY_LIMIT = 10;
let early: string[] | null = [];

export function reportAction(name: string): void {
  if (early && early.length < EARLY_LIMIT) early.push(name);
  if (typeof dispatchEvent === 'function')
    dispatchEvent(new CustomEvent(USAGE_ACTION, { detail: name }));
}

/** Called once by the tracker as it starts: hands over the early actions and stops keeping them. */
export function takeEarlyActions(): string[] {
  const taken = early ?? [];
  early = null;
  return taken;
}

/**
 * Names a control for the usage dashboard, for spreading into a props object. In JSX, write
 * `data-usage="name"` directly. Names are fixed slugs, such as "catalog.search".
 */
export function usage(action: string): { 'data-usage': string } {
  return { 'data-usage': action };
}
