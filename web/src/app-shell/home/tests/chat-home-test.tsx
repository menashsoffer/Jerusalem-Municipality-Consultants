// The administrator's chat home: what is urgent, quick questions, and the way to the pages home.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { ConversationProvider } from '../../../features/assistant/conversation.tsx';
import type { ask } from '../../../features/assistant/api/ask.ts';
import { ChatHome } from '../chat-home.tsx';
import { readHomeView } from '../model/home-view.ts';
import type { WaitingItem } from '../model/overview.ts';

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

function item(n: number): WaitingItem {
  const id = String(n);
  return {
    id,
    tone: 'warning',
    badge: 'ב',
    title: `נושא ${id}`,
    detail: '',
    action: `פתח ${id}`,
    to: `/x${id}`,
  };
}

function open(count: number) {
  const asker = vi.fn<typeof ask>(() => Promise.resolve({ ok: true, text: 'תשובה' }));
  const items = Array.from({ length: count }, (_, n) => item(n + 1));
  render(
    <MemoryRouter>
      <ConversationProvider asker={asker}>
        <ChatHome items={items} />
      </ConversationProvider>
    </MemoryRouter>,
  );
  return asker;
}

it('lists the first three items as links and asks for the rest in the chat', async () => {
  const asker = open(5);
  expect(screen.getByRole('link', { name: 'פתח 1' }).getAttribute('href')).toBe('/x1');
  expect(screen.queryByText('נושא 4')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'יש עוד 2 דברים שמחכים לך. להציג?' }));
  expect(asker).toHaveBeenCalledWith('מה מחכה לי?', []);
  expect(await screen.findByText('תשובה')).toBeTruthy();
});

it('sends a quick question with one click', async () => {
  const asker = open(0);
  expect(screen.getByText('אין כרגע משהו שמחכה לך.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /איזה הליך מתאים/ }));
  expect(asker).toHaveBeenCalledTimes(1);
  await screen.findByText('תשובה');
});

it('remembers the choice of the pages home', () => {
  open(0);
  expect(readHomeView()).toBe('chat');
  fireEvent.click(screen.getByRole('button', { name: 'תצוגת עמודים' }));
  expect(readHomeView()).toBe('pages');
});

it('leads to the procurement guide', () => {
  open(0);
  expect(screen.getByRole('link', { name: 'לומדת התהליכים' }).getAttribute('href')).toBe('/guide');
});
