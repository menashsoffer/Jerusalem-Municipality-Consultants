// Lists the known shortcuts in the code: comments of the form
// `shortcut: <the limit>, <when to upgrade>` (coding standards, section 3).
// Run: node scripts/lint/shortcut-debt.ts
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Shortcut {
  file: string;
  line: number;
  note: string;
}

export const SHORTCUT_PATHS = ['web/src', 'supabase', 'scripts'];

// A comment line (//, /*, *, # or --) that starts with "shortcut:".
const SHORTCUT = /^\s*(?:\/\/|\/\*+|\*|#|--)\s*shortcut:\s*(.*?)\s*(?:\*\/)?\s*$/iu;

export function findInText(file: string, text: string): Shortcut[] {
  return text.split('\n').flatMap((content, index) => {
    const match = SHORTCUT.exec(content);
    return match ? [{ file, line: index + 1, note: match[1] ?? '' }] : [];
  });
}

export function findInFiles(root: string, files: string[]): Shortcut[] {
  return files.flatMap((file) => findInText(file, readFileSync(join(root, file), 'utf8')));
}

function trackedFiles(root: string): string[] {
  const out = execFileSync('git', ['ls-files', '--', ...SHORTCUT_PATHS], { cwd: root });
  return out.toString('utf8').split('\n').filter(Boolean);
}

export function formatList(shortcuts: Shortcut[]): string {
  const lines = shortcuts.map(({ file, line, note }) => `${file}:${String(line)}  ${note}`);
  return [...lines, `${String(shortcuts.length)} shortcut(s)`].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  console.log(formatList(findInFiles(root, trackedFiles(root))));
}
