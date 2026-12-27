// The "מנש" button and chat: administrators only; answers with named links and supplier cards.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import * as catalog from '../../../data/react-catalog.ts';
import type { Access, Role } from '../../../data/access.ts';
import type { CatalogState } from '../../../data/snapshot.ts';
import type { Supplier } from '../../../catalog-model.ts';
import type { Reply } from '../api/ask.ts';
import { AssistantChat } from '../assistant-chat.tsx';
import { AssistantLauncher } from '../assistant-launcher.tsx';

afterEach(cleanup);
// jsdom has no layout: every line reports this offset, and the page must never be scrolled.
const LINE_OFFSET = 240;
const pageScrolled = vi.fn();
beforeEach(() => {
  Element.prototype.scrollIntoView = pageScrolled;
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(LINE_OFFSET);
});

function signedInAs(role: Role | null): void {
  const access: Access | null = role
    ? {
        state: 'active',
        member: true,
        admin: role === 'admin',
        editor: role === 'editor',
        manager: role === 'unit_manager',
        grants: [{ role, unitId: null }],
      }
    : null;
  vi.spyOn(catalog, 'useCatalogSnapshot').mockReturnValue({ access } as unknown as CatalogState);
}

const A = '10000000-0000-4000-8000-00000000000a';
const B = '10000000-0000-4000-8000-00000000000b';

function supplier(id: string, name: string, registries: string[]): Supplier {
  const memberships = registries.map((registry) => ({ registry }));
  return { id, name, inactive: null, memberships } as unknown as Supplier;
}

function withSuppliers(suppliers: Supplier[]): void {
  vi.spyOn(catalog, 'useCatalogSnapshot').mockReturnValue({ suppliers } as unknown as CatalogState);
}

async function answered(text: string) {
  const asker = replying({ ok: true, text });
  render(<AssistantChat asker={asker} />);
  fireEvent.change(screen.getByLabelText('השאלה שלך'), { target: { value: 'ש' } });
  fireEvent.click(screen.getByRole('button', { name: 'שליחה' }));
  await screen.findByText(text.split('\n')[0] ?? '');
  return asker;
}

function replying(reply: Reply) {
  return vi.fn(() => Promise.resolve(reply));
}

describe('who sees מנש', () => {
  it.each<Role>(['viewer', 'editor', 'unit_manager', 'auditor'])('hidden for %s', (role) => {
    signedInAs(role);
    render(<AssistantLauncher />);
    expect(screen.queryByRole('button', { name: /מנש/u })).toBeNull();
  });

  it('hidden when signed out', () => {
    signedInAs(null);
    render(<AssistantLauncher />);
    expect(screen.queryByRole('button', { name: /מנש/u })).toBeNull();
  });

  it('shown to an administrator, opening the chat dialog', () => {
    signedInAs('admin');
    render(<AssistantLauncher asker={replying({ ok: true, text: 'שלום' })} />);
    const button = screen.getByRole('button', { name: 'שיחה עם מנש, העוזר של האתר' });
    expect(button.getAttribute('commandfor')).toBe('assistant-chat');
    expect(document.getElementById('assistant-chat')?.tagName).toBe('DIALOG');
  });
});

describe('the chat', () => {
  it('sends with Enter and shows the answer, with in-site links only', async () => {
    const asker = replying({
      ok: true,
      text: 'ראו #/catalog או https://example.com <script>x</script>',
    });
    render(<AssistantChat asker={asker} />);
    const box = screen.getByLabelText('השאלה שלך');
    fireEvent.change(box, { target: { value: 'איפה מחפשים ספק?' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(asker).toHaveBeenCalledWith('איפה מחפשים ספק?', []);
    const link = await screen.findByRole('link', { name: 'איתור ספקים' });
    expect(link.getAttribute('href')).toBe('#/catalog');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByRole('log').textContent).toContain('<script>x</script>');
    expect((box as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByRole('log').scrollTop).toBe(LINE_OFFSET);
    expect(pageScrolled).not.toHaveBeenCalled();
  });

  it('shows one supplier as a card with its registries and a button to its page', async () => {
    withSuppliers([supplier(A, 'אדריכלות נוף בע"מ', [])]);
    await answered(`נמצא ספק אחד\n[אדריכלות](#/supplier/${A})`);
    const button = screen.getByRole('link', { name: 'פתיחת דף הספק' });
    expect(button.getAttribute('href')).toBe(`#/supplier/${A}`);
    expect(screen.getByText('אדריכלות נוף בע"מ')).toBeTruthy();
    expect(screen.getByText('אין מאגר רשום')).toBeTruthy();
  });

  it('shows several suppliers as rows that open their pages', async () => {
    withSuppliers([supplier(A, 'אלף', ['מאגר אדריכלות']), supplier(B, 'בית', [])]);
    await answered(`נמצאו 2 ספקים\n[אלף](#/supplier/${A})\n[בית](#/supplier/${B})`);
    const rows = screen.getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      `#/supplier/${A}`,
      `#/supplier/${B}`,
    ]);
    expect(rows[0]?.textContent).toContain('מאגר אדריכלות');
    expect(screen.queryByRole('link', { name: 'פתיחת דף הספק' })).toBeNull();
  });

  it('asks a follow-up question with one click', async () => {
    const asker = await answered('תשובה\n» מי עוד?');
    fireEvent.click(screen.getByRole('button', { name: 'מי עוד?' }));
    expect(asker).toHaveBeenLastCalledWith('מי עוד?', []);
  });

  it('shows a refusal as a line in the conversation', async () => {
    render(<AssistantChat asker={replying({ ok: false, text: 'העוזר עדיין לא זמין' })} />);
    fireEvent.change(screen.getByLabelText('השאלה שלך'), { target: { value: 'ש' } });
    fireEvent.click(screen.getByRole('button', { name: 'שליחה' }));
    expect(await screen.findByText('העוזר עדיין לא זמין')).toBeTruthy();
  });

  it('shows "thinking" while waiting and does not send twice', async () => {
    let finish: (reply: Reply) => void = () => undefined;
    const asker = vi.fn(
      () =>
        new Promise<Reply>((resolve) => {
          finish = resolve;
        }),
    );
    render(<AssistantChat asker={asker} />);
    const box = screen.getByLabelText('השאלה שלך');
    fireEvent.change(box, { target: { value: 'א' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.getByRole('status').textContent).toBe('מנש חושב…');
    fireEvent.change(box, { target: { value: 'ב' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(asker).toHaveBeenCalledTimes(1);
    finish({ ok: true, text: 'סיום' });
    expect(await screen.findByText('סיום')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('ignores an empty question and keeps Shift+Enter for a new line', () => {
    const asker = replying({ ok: true, text: 'x' });
    render(<AssistantChat asker={asker} />);
    const box = screen.getByLabelText('השאלה שלך');
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.change(box, { target: { value: 'שורה' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(asker).not.toHaveBeenCalled();
  });
});

describe('proposed actions', () => {
  it('shows each proposal as a card, named from the site catalog', async () => {
    withSuppliers([supplier(A, 'חברת אלף', [])]);
    const proposal = {
      action: 'supplier_status' as const,
      params: { supplier: A, active: false, reason: 'פורקה' },
      summary: 'סימון הספק כלא פעיל. סיבה: פורקה',
    };
    render(<AssistantChat asker={replying({ ok: true, text: 'הכנתי', proposals: [proposal] })} />);
    fireEvent.change(screen.getByLabelText('השאלה שלך'), { target: { value: 'ש' } });
    fireEvent.click(screen.getByRole('button', { name: 'שליחה' }));
    await screen.findByText(proposal.summary);
    expect(screen.getByRole('region', { name: 'פעולה מוצעת' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'אישור' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'חברת אלף' }).getAttribute('href')).toBe(
      `#/supplier/${A}`,
    );
  });
});
