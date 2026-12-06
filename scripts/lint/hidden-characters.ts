// Finds invisible and bidi control characters in the files agents read as
// instructions (vendored skills, hooks, pipeline prompts, AGENTS.md). Such
// characters can hide text from a human reviewer while the model still reads
// it, so a copied skill must not bring any in.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface HiddenCharacter {
  file: string;
  line: number;
  code: string;
}

// Zero-width (U+200B-U+200D), marks (U+200E, U+200F), bidi embedding and
// isolates (U+202A-U+202E, U+2066-U+2069), word joiner (U+2060), BOM (U+FEFF).
const HIDDEN = /[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu;

export const AGENT_INSTRUCTION_PATHS = ['AGENTS.md', 'CLAUDE.md', '.claude', '.github/prompts'];

// A zero-width joiner between two emoji builds one emoji (woman + laptop):
// that one is visible.
const EMOJI_BEFORE = /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?$/u;
const EMOJI_AFTER = /^\p{Extended_Pictographic}/u;

function isEmojiJoiner(line: string, index: number): boolean {
  return (
    line[index] === '\u200D' &&
    EMOJI_BEFORE.test(line.slice(0, index)) &&
    EMOJI_AFTER.test(line.slice(index + 1))
  );
}

export function findInText(file: string, text: string): HiddenCharacter[] {
  return text.split('\n').flatMap((content, index) =>
    [...content.matchAll(HIDDEN)]
      .filter((match) => !isEmojiJoiner(content, match.index))
      .map((match) => ({
        file,
        line: index + 1,
        code: `U+${(match[0].codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`,
      })),
  );
}

function filesUnder(root: string, path: string): string[] {
  const full = join(root, path);
  if (!statSync(full).isDirectory()) return [path];
  return readdirSync(full, { recursive: true, encoding: 'utf8' })
    .map((entry) => join(path, entry))
    .filter((entry) => statSync(join(root, entry)).isFile());
}

export function findInRepository(root: string, paths = AGENT_INSTRUCTION_PATHS): HiddenCharacter[] {
  return paths
    .flatMap((path) => filesUnder(root, path))
    .flatMap((file) => findInText(file, readFileSync(join(root, file), 'utf8')));
}
