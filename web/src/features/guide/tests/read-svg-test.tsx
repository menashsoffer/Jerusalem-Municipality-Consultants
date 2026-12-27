import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { readSvg } from '../art/read-svg.ts';

const FOLDER = 'web/src/features/guide/art/scenes';
const files = readdirSync(FOLDER);

function parsed(text: string): Element {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  root.removeAttribute('xmlns');
  return root;
}

test('there are scene files to read', () => {
  expect(files.length).toBeGreaterThan(30);
});

test.each(files)('%s is read exactly as a browser parses it', (file) => {
  const text = readFileSync(`${FOLDER}/${file}`, 'utf8');
  expect(readSvg(text)?.isEqualNode(parsed(text))).toBe(true);
});

test('a text without a picture gives nothing', () => {
  expect(readSvg('')).toBeNull();
  expect(readSvg('no picture')).toBeNull();
});
