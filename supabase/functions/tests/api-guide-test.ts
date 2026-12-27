import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { searchWords, wordPattern } from '../api/domains/guide/service.ts';
import { get, harness, post, type Harness } from './api-support.ts';

// /api/guide/... over the real guide content (migrations 20270101000000 and 000100).

interface Index {
  parties: { id: number; color: string }[];
  processes: { id: number; title: string; hidden: boolean }[];
  menu: { menu: string; label: string }[];
  supplier_documents: unknown[];
}
interface Process {
  title: string;
  parties: { id: number; name: string }[];
  steps: { id: number; kind: string; party_id: number | null; has_amount: boolean }[];
  transitions: { from: number | null; to: number | null; verification: string }[];
  links: { step_id: number; kind: string; url: string | null; process_id: number | null }[];
}
type Found = { id: number; title: string; steps: { body: string }[] }[];

async function refusal(action: Promise<unknown>): Promise<string> {
  try {
    await action;
    return 'ok';
  } catch (error) {
    return (error as { code: string }).code;
  }
}

describe('api /guide', () => {
  let h: Harness;
  let payment: number;
  before(async () => {
    h = await harness();
    const index = (await get(h, USERS.viewer, '/guide/index')) as Index;
    payment = index.processes.find((p) => p.title === 'תשלום')?.id ?? 0;
  });
  after(async () => {
    await h.close();
  });

  it('gives a member the menu, the processes and the supplier documents', async () => {
    const index = (await get(h, USERS.viewer, '/guide/index')) as Index;
    assert.equal(index.processes.length, 19);
    assert.equal(index.parties.length, 9);
    assert.equal(index.supplier_documents.length, 10);
    const home = index.menu.filter((item) => item.menu === 'home').map((item) => item.label);
    assert.equal(home.length, 4);
    assert.deepEqual(
      index.processes.filter((p) => p.hidden).map((p) => p.title),
      ['רכישת טובין'],
    );
  });

  it('gives one process with its steps, connectors and links', async () => {
    const found = (await post(h, USERS.editor, {
      path: '/guide/process',
      body: { id: payment },
    })) as Process;
    assert.equal(found.title, 'תשלום');
    assert.equal(found.steps.length, 10);
    assert.equal(found.transitions.length, 10);
    const ids = new Set(found.steps.map((step) => step.id));
    assert.ok(found.transitions.every((t) => t.from === null || ids.has(t.from)));
    const moves = found.links.filter((link) => link.kind === 'process');
    assert.equal(moves.length, 1);
    assert.ok(found.steps.some((step) => step.kind === 'signatures'));
    const named = new Set(found.parties.map((p) => p.id));
    assert.ok(found.steps.every((step) => step.party_id === null || named.has(step.party_id)));
    assert.ok(found.parties.length < 9);
  });

  it('answers 404 for a process that is not there', async () => {
    assert.equal(
      await refusal(post(h, USERS.admin, { path: '/guide/process', body: { id: 999 } })),
      'P0002',
    );
  });

  it('finds the process a question is about, best match first', async () => {
    const found = (await post(h, USERS.viewer, {
      path: '/guide/search',
      body: { query: 'שובר תשלום' },
    })) as Found;
    assert.ok(found.length > 0 && found.length <= 5);
    assert.equal(found[0]?.title, 'תשלום');
    assert.ok(found.every((p) => p.steps.length >= 1 && p.steps.length <= 3));
  });

  it('answers an empty list when no word is long enough or nothing matches', async () => {
    const none = await post(h, USERS.viewer, { path: '/guide/search', body: { query: 'א ב' } });
    assert.deepEqual(none, []);
    const odd = await post(h, USERS.viewer, { path: '/guide/search', body: { query: '%_\\zzq' } });
    assert.deepEqual(odd, []);
  });

  it('shows nothing to a pending user and refuses without a token', async () => {
    assert.deepEqual(((await get(h, USERS.pending, '/guide/index')) as Index).processes, []);
    const hidden = post(h, USERS.pending, { path: '/guide/process', body: { id: payment } });
    assert.equal(await refusal(hidden), 'P0002');
    assert.equal(await refusal(get(h, null, '/guide/index')), 'unauthorized');
  });

  it('refuses unknown fields and short queries', async () => {
    const extra = post(h, USERS.viewer, { path: '/guide/process', body: { id: 1, more: 1 } });
    assert.equal(await refusal(extra), 'invalid_input');
    const short = post(h, USERS.viewer, { path: '/guide/search', body: { query: 'x' } });
    assert.equal(await refusal(short), 'invalid_input');
  });

  it('escapes LIKE characters and keeps distinct words', () => {
    assert.equal(wordPattern('5%_a\\'), '%5\\%\\_a\\\\%');
    assert.deepEqual(searchWords('תשלום  תשלום ספק א'), ['תשלום', 'ספק']);
  });
});
