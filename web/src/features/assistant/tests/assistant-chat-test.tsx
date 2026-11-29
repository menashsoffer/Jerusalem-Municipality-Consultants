// The "מנש" button and chat: shown to administrators only, answers shown as text.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import * as catalog from '../../../data/react-catalog.ts';
import type { Access, Role } from '../../../data/access.ts';
import type { CatalogState } from '../../../data/snapshot.ts';
import type { Reply } from '../api/ask.ts';
import { AssistantChat, AssistantLauncher } from '../assistant-chat.tsx';

afterEach(cleanup);
// jsdom has no layout; the chat shows each new line from its start.
const scrolled = vi.fn();
beforeEach(() => {
  Element.prototype.scrollIntoView = scrolled;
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
    expect(asker).toHaveBeenCalledWith('איפה מחפשים ספק?');
    const link = await screen.findByRole('link', { name: '#/catalog' });
    expect(link.getAttribute('href')).toBe('#/catalog');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByRole('log').textContent).toContain('<script>x</script>');
    expect((box as HTMLTextAreaElement).value).toBe('');
    expect(scrolled).toHaveBeenLastCalledWith({
      block: 'start',
      behavior: 'smooth',
    });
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
