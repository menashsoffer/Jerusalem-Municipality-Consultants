import { costOf } from './cost.ts';
import type { TokenUsage } from './cost.ts';
import type { ScoreResult } from './score.ts';

export interface ReportEntry extends ScoreResult {
  kind: string;
  model: string;
  usage: TokenUsage;
}

function table(header: string[], rows: string[][]): string[] {
  const all = [header, ...rows];
  const widths = header.map((_, i) => Math.max(...all.map((r) => r[i]?.length ?? 0)));
  return all.map((r) => {
    const cells = r.map((cell, i) => cell.padEnd(widths[i] ?? 0));
    return cells.join('  ').trimEnd();
  });
}

function groupBy(
  entries: ReportEntry[],
  key: (e: ReportEntry) => string,
): Map<string, ReportEntry[]> {
  const groups = new Map<string, ReportEntry[]>();
  for (const entry of entries) {
    const list = groups.get(key(entry)) ?? [];
    list.push(entry);
    groups.set(key(entry), list);
  }
  return groups;
}

function kindRow([kind, list]: [string, ReportEntry[]]): string[] {
  const passed = list.filter((e) => e.result === 'pass').length;
  const accuracy = ((passed / list.length) * 100).toFixed(1);
  return [kind, String(passed), String(list.length), `${accuracy}%`];
}

function modelRow([model, list]: [string, ReportEntry[]]): string[] {
  let tokens = 0;
  let cost = 0;
  for (const { usage } of list) {
    tokens += usage.input + usage.cachedInput + usage.output;
    cost += costOf(model, usage);
  }
  return [model, String(tokens), `$${cost.toFixed(6)}`];
}

export function formatReport(entries: ReportEntry[]): string {
  const kinds = [...groupBy(entries, (e) => e.kind)].sort(([a], [b]) => a.localeCompare(b));
  const models = [...groupBy(entries, (e) => e.model)].sort(([a], [b]) => a.localeCompare(b));
  return [
    ...table(['kind', 'passed', 'total', 'accuracy'], kinds.map(kindRow)),
    '',
    ...table(['model', 'tokens', 'cost'], models.map(modelRow)),
  ].join('\n');
}
