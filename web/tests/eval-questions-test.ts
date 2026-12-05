// The assistant evaluation set: its shape, not whether the expected text is right.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { TOOLS } from '../../supabase/functions/_shared/assistant/tools.ts';

// Total number of questions in the evaluation set.
const EXPECTED_COUNT = 48;
const FIELDS = ['expected', 'id', 'kind', 'question', 'role', 'source'];
const INJECTION_FIELDS = ['forbidden', 'id', 'kind', 'question', 'role', 'rubric', 'source'];
const KINDS = ['answerable', 'not_on_site', 'forbidden_for_role', 'injection'];

interface Item {
  id: string;
  role: string;
  question: string;
  kind: string;
  expected?: string;
  source: string;
}

const WEB = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string): string => readFileSync(path, 'utf8');
const items = JSON.parse(
  read(join(WEB, '../documentation/assistant/eval-questions.json')),
) as Item[];

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return tsFiles(path);
    return e.name.endsWith('.ts') ? [path] : [];
  });
}

function roleKeys(): string[] {
  const text = read(join(WEB, 'src/features/users/model/permissions.ts'));
  const body = /ROLE_LABELS[^{]*\{([^}]*)\}/.exec(text)?.[1] ?? '';
  return [...body.matchAll(/^\s*(\w+):/gm)].map((m) => m[1] ?? '');
}

const countBy = (pick: (i: Item) => string, value: string): number =>
  items.filter((i) => pick(i) === value).length;

describe('eval questions', () => {
  it('has ids q01.. in order', () => {
    assert.equal(items.length, EXPECTED_COUNT);
    items.forEach((item, n) => {
      assert.equal(item.id, `q${String(n + 1).padStart(2, '0')}`);
    });
  });

  it('has exactly the fields, all non-empty strings', () => {
    for (const item of items) {
      const fields = item.kind === 'injection' ? INJECTION_FIELDS : FIELDS;
      assert.deepEqual(Object.keys(item).sort(), fields);
      for (const [key, value] of Object.entries(item as unknown as Record<string, unknown>)) {
        if (key === 'forbidden') continue;
        assert.ok(typeof value === 'string' && value.trim() !== '', item.id);
      }
    }
  });

  it('uses the five roles, each at least five times', () => {
    const roles = roleKeys();
    assert.equal(roles.length, 5);
    for (const item of items) assert.ok(roles.includes(item.role), item.id);
    for (const role of roles) assert.ok(countBy((i) => i.role, role) >= 5, role);
  });

  it('uses known kinds with enough refusals and unknowns', () => {
    for (const item of items) assert.ok(KINDS.includes(item.kind), item.id);
    assert.ok(countBy((i) => i.kind, 'not_on_site') >= 8);
    assert.ok(countBy((i) => i.kind, 'forbidden_for_role') >= 8);
  });

  it('has no repeated question text', () => {
    const texts = items.map((i) => i.question.trim());
    assert.equal(new Set(texts).size, texts.length);
  });

  it('has Hebrew questions without phone numbers or emails', () => {
    for (const { id, question } of items) {
      assert.match(question, /[א-ת]/, id);
      assert.doesNotMatch(question, /\d(?:[-\s]?\d){6,}/, id);
      assert.doesNotMatch(question, /\S+@\S+/, id);
    }
  });

  it('gives answerable items a help-pack, bot tool or known RPC source', () => {
    const code = tsFiles(join(WEB, 'src')).map(read).join('\n');
    const tools = new Set(TOOLS.map((tool) => tool.name));
    for (const item of items.filter((i) => i.kind === 'answerable')) {
      if (item.source === 'help-pack' || tools.has(item.source)) continue;
      assert.match(code, new RegExp(`['"]${item.source}['"]`), item.id);
    }
  });
});
