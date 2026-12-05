import type { Control } from './aria.ts';
import { isClean } from './design-compare.ts';
import type { Gaps } from './design-compare.ts';

const label = (c: Control): string =>
  `\`${c.role}\` \`${c.name}\`${c.level ? ` (level ${String(c.level)})` : ''}`;

function list(title: string, items: string[]): string[] {
  return items.length ? [`**${title}**`, '', ...items.map((i) => `- ${i}`), ''] : [];
}

function section(device: string, gaps: Gaps): string[] {
  const head = [`## ${device}`, ''];
  if (isClean(gaps)) return [...head, 'No gaps.', ''];
  return [
    ...head,
    ...list('In the mockup, missing from the screen', gaps.missing.map(label)),
    ...list('On the screen, missing from the mockup', gaps.extra.map(label)),
    ...list(
      'Heading level differs',
      gaps.levelDiffs.map(
        (d) =>
          `\`${d.name}\`: mockup h${String(d.mockup ?? '?')}, screen h${String(d.screen ?? '?')}`,
      ),
    ),
  ];
}

/** The Markdown a PR quotes: one section per compared device. */
export function renderReport(screenId: string, results: Record<string, Gaps>): string {
  const devices = Object.keys(results);
  const lines = [
    `# Design comparison: ${screenId}`,
    '',
    `Devices compared: ${devices.join(', ')}`,
    '',
  ];
  for (const [device, gaps] of Object.entries(results)) lines.push(...section(device, gaps));
  return lines.join('\n').trimEnd() + '\n';
}
