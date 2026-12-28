import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { SupplierDetail } from '../../../data/supplier-detail.ts';
import * as rpc from '../../../data/rpc.ts';
import { FixAction, type FixRights } from '../components/fix-action.tsx';
import type { Fix } from '../model/verdict.ts';

const supplier = { id: 's1', display_name: 'ספק דמה' } as SupplierDetail['supplier'];
const ADMIN: FixRights = { editor: true, admin: true, manages: () => true };
const EDITOR: FixRights = { editor: true, admin: false, manages: () => false };
const VIEWER: FixRights = { editor: false, admin: false, manages: () => false };
const SEARCH = { name: 'חיפוש מספר ברשם' };

function show(fix: Fix, rights: FixRights) {
  render(
    <MemoryRouter>
      <FixAction fix={fix} supplier={supplier} rights={rights} />
    </MemoryRouter>,
  );
}
function answer(body: unknown, status = 200) {
  vi.spyOn(rpc, 'freshToken').mockResolvedValue('token');
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
}
const all = { companies_registrar: 'ok', guidestar: 'ok' };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the action beside a verdict row', () => {
  it('leads whoever manages the registry to its page, and nobody else', () => {
    const unit = (id: string | null) => id === 'u1';
    const fix: Fix = { kind: 'validity', version: 'v7', unitId: 'u1' };
    show(fix, { ...EDITOR, manages: unit });
    const link = screen.getByRole('link', { name: 'קביעת תוקף' });
    expect(link.getAttribute('href')).toBe('/registries/v7');
    cleanup();
    show({ ...fix, unitId: 'u2' }, { ...EDITOR, manages: unit });
    expect(screen.queryByRole('link')).toBeNull();
    cleanup();
    show({ ...fix, kind: 'document' }, ADMIN);
    expect(screen.getByRole('link', { name: 'בדיקה מול המסמך' })).toBeDefined();
  });

  it('does not offer the search to a viewer', () => {
    show({ kind: 'find-number' }, VIEWER);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('searches the registries and leads an admin to choose among what was found', async () => {
    const fetcher = answer({ candidates: [{}, {}], sources: all });
    show({ kind: 'find-number' }, ADMIN);
    await userEvent.click(screen.getByRole('button', SEARCH));
    expect(await screen.findByText('נמצאו 2 מספרים אפשריים.')).toBeDefined();
    const link = screen.getByRole('link', { name: 'לבחירת המספר' });
    expect(link.getAttribute('href')).toBe(`/identifiers?q=${encodeURIComponent('ספק דמה')}`);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toMatch(/\/functions\/v1\/supplier-identifiers$/u);
    expect(init?.body).toBe('{"supplier_id":"s1"}');
  });

  it('tells an editor that an admin decides', async () => {
    answer({ candidates: [{}], sources: all });
    show({ kind: 'find-number' }, EDITOR);
    await userEvent.click(screen.getByRole('button', SEARCH));
    expect(await screen.findByText('נמצא מספר אחד אפשרי.')).toBeDefined();
    expect(screen.getByText('מנהל מערכת יבחר את המספר הנכון.')).toBeDefined();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says when nothing was found, and when a registry did not answer', async () => {
    answer({ candidates: [], sources: all });
    show({ kind: 'find-number' }, ADMIN);
    await userEvent.click(screen.getByRole('button', SEARCH));
    expect(await screen.findByText('לא נמצא מספר בשם הזה ברשמים.')).toBeDefined();
    cleanup();
    answer({ candidates: [], sources: { ...all, guidestar: 'failed' } });
    show({ kind: 'find-number' }, ADMIN);
    await userEvent.click(screen.getByRole('button', SEARCH));
    expect(await screen.findByText('לא נמצא מספר, אבל לא כל הרשמים ענו.')).toBeDefined();
  });

  it('says the search failed and keeps the button', async () => {
    answer({ error: 'Too many lookups' }, 429);
    show({ kind: 'find-number' }, ADMIN);
    await userEvent.click(screen.getByRole('button', SEARCH));
    expect(await screen.findByText('החיפוש לא הצליח. אפשר לנסות שוב.')).toBeDefined();
    expect(screen.getByRole('button', SEARCH)).toBeDefined();
  });
});
