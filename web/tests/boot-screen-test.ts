import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { it } from 'node:test';

import { JSDOM, VirtualConsole } from 'jsdom';

import { signalBootFailed, signalBootReady } from '../src/lib/boot-signal.ts';

const html = await readFile('web/index.html', 'utf8');
const script = await readFile('web/public/boot.js', 'utf8');
const main = await readFile('web/src/main.tsx', 'utf8');

// jsdom cannot reload a page; it reports the attempt as "not implemented", which proves the call.
function load(reloads: string[] = []) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => reloads.push(error.message));
  const dom = new JSDOM(html.replace(/<script[^>]*><\/script>/g, ''), {
    runScripts: 'outside-only',
    url: 'https://example.test/',
    virtualConsole,
  });
  dom.window.eval(script);
  const el = dom.window.document.getElementById('boot-failed');
  assert.ok(el);
  return { win: dom.window as unknown as Window & typeof globalThis, el };
}

it('has an alert container, hidden by default, with heading, steps and actions', () => {
  const { el } = load();
  assert.equal(el.getAttribute('role'), 'alert');
  assert.equal(el.hidden, true);
  assert.equal(el.querySelector('h1')?.textContent, 'האתר לא נפתח');
  assert.equal(el.querySelectorAll('li').length, 2);
  assert.equal(el.querySelector('button')?.textContent, 'טעינה מחדש');
  assert.equal(el.querySelector('a')?.getAttribute('href'), '#/catalog');
});

it('shows after 15 seconds and not before', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { el } = load();
  t.mock.timers.tick(14999);
  assert.equal(el.hidden, true);
  t.mock.timers.tick(1);
  assert.equal(el.hidden, false);
});

it('never shows when the ready event came first', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { win, el } = load();
  signalBootReady(win);
  t.mock.timers.tick(20000);
  assert.equal(el.hidden, true);
});

it('shows on the failed event and hides again on ready', () => {
  const { win, el } = load();
  signalBootFailed(win);
  assert.equal(el.hidden, false);
  signalBootReady(win);
  assert.equal(el.hidden, true);
});

it('main.tsx no longer renders the bare error line', () => {
  assert.ok(!main.includes('<p role="alert">'));
  assert.ok(main.includes('signalBootFailed()'));
});

it('reloads the page from the reload button', () => {
  const reloads: string[] = [];
  const { win, el } = load(reloads);
  el.querySelector<HTMLElement>('[data-boot=reload]')?.click();
  assert.equal(win.location.hash, '');
  assert.equal(reloads.length, 1);
  assert.match(reloads[0] ?? '', /navigation/i);
});

it('opens the catalog and reloads from the catalog action', () => {
  const reloads: string[] = [];
  const { win, el } = load(reloads);
  el.querySelector<HTMLElement>('[data-boot=catalog]')?.click();
  assert.equal(win.location.hash, '#/catalog');
  assert.equal(reloads.length, 1);
});
