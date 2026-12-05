import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';

// DESIGN.md 8: transitions and animations run only inside a `prefers-reduced-motion` block, so
// a visitor who asked for less motion gets none. A fade of opacity alone is the one exception,
// because that is what the reduced version itself shows.
const root = new URL('../../', import.meta.url).pathname;
// Delays and durations alone start nothing, so only the properties that start motion count.
const motion = /^\s*(transition|animation)(-property|-name)?\s*:\s*([^;]*)/;

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

function allowed(value: string): boolean {
  return value.trim() === 'none' || /^opacity\b/.test(value.trim());
}

function unguarded(line: string, headers: string[]): boolean {
  const match = motion.exec(line);
  if (!match || allowed(match[3] ?? '')) return false;
  return !headers.some((header) => header.includes('prefers-reduced-motion'));
}

// Each `{` opens a block whose header is the text since the previous `{`, `}` or `;`.
function track(line: string, headers: string[], pending: string): string {
  let text = pending;
  for (const char of line) {
    if (char === '{') headers.push(text);
    if (char === '}') headers.pop();
    text = '{};'.includes(char) ? '' : text + char;
  }
  return `${text} `;
}

function unguardedMotion(css: string): string[] {
  const headers: string[] = [];
  let pending = '';
  return css
    .split('\n')
    .filter((line) => {
      const found = unguarded(line, headers);
      pending = track(line, headers, pending);
      return found;
    })
    .map((line) => line.trim());
}

it('keeps every transition and animation behind prefers-reduced-motion', () => {
  const problems = cssFiles(root).flatMap((file) =>
    unguardedMotion(readFileSync(file, 'utf8')).map(
      (line) => `${file.slice(root.length)}: ${line}`,
    ),
  );
  assert.deepEqual(problems, []);
});

it('finds motion outside the guard and accepts it inside', () => {
  const css =
    '.a {\n  transition: color 1s;\n  @media (prefers-reduced-motion: no-preference) {\n' +
    '    transition: color 1s;\n  }\n  transition: opacity 1s;\n  animation: none;\n}\n';
  assert.deepEqual(unguardedMotion(css), ['transition: color 1s;']);
});
