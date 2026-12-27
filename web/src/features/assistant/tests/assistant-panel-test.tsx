// Wide screens: מנש opens beside the page, its edge moves, and the conversation is shared.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import * as catalog from '../../../data/react-catalog.ts';
import type { CatalogState } from '../../../data/snapshot.ts';
import type { ask } from '../api/ask.ts';
import { AssistantLauncher } from '../assistant-launcher.tsx';
import { ConversationProvider } from '../conversation.tsx';
import { DEFAULT_WIDTH, STEP } from '../model/panel-width.ts';

const OPEN = 'שיחה עם מנש, העוזר של האתר';
const root = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('innerWidth', 1400);
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const access = { state: 'active', member: true, admin: true };
  vi.spyOn(catalog, 'useCatalogSnapshot').mockReturnValue({ access } as unknown as CatalogState);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openPanel(asker: typeof ask = () => Promise.resolve({ ok: true, text: 'שלום' })) {
  render(
    <ConversationProvider asker={asker}>
      <AssistantLauncher />
    </ConversationProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: OPEN }));
  await screen.findByRole('complementary');
}

it('makes room on the page while open and gives it back when closed', async () => {
  await openPanel();
  expect(screen.getByRole('complementary', { name: 'מנש, העוזר של האתר' })).toBeTruthy();
  expect(root.style.getPropertyValue('--assistant-panel-size')).toBe(`${String(DEFAULT_WIDTH)}px`);
  fireEvent.click(screen.getByRole('button', { name: 'סגירת העוזר' }));
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(root.dataset.assistantPanel).toBeUndefined();
});

it('changes width with the keyboard and with the widen button', async () => {
  await openPanel();
  const edge = screen.getByRole('slider', { name: 'רוחב העוזר' });
  fireEvent.keyDown(edge, { key: 'ArrowRight' });
  expect(edge.getAttribute('aria-valuenow')).toBe(String(DEFAULT_WIDTH + STEP));
  fireEvent.click(screen.getByRole('button', { name: 'הרחבת העוזר' }));
  expect(edge.getAttribute('aria-valuenow')).toBe(edge.getAttribute('aria-valuemax'));
  fireEvent.click(screen.getByRole('button', { name: 'הקטנת העוזר והצגת העמוד' }));
  expect(edge.getAttribute('aria-valuenow')).toBe(String(DEFAULT_WIDTH));
});

it('keeps the conversation when the panel is closed and opened again', async () => {
  await openPanel();
  const box = screen.getByLabelText('השאלה שלך');
  fireEvent.change(box, { target: { value: 'היי' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText('שלום');
  fireEvent.click(screen.getByRole('button', { name: 'סגירת העוזר' }));
  fireEvent.click(screen.getByRole('button', { name: OPEN }));
  expect(screen.getByText('שלום')).toBeTruthy();
});
