// The floating מנש button hides less of the page (UX review #513): it shrinks once the page is
// scrolled, the page keeps room for it at its end, and its chat opens with a first line.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import * as catalog from '../../../data/react-catalog.ts';
import type { CatalogState } from '../../../data/snapshot.ts';
import { AssistantLauncher } from '../assistant-launcher.tsx';
import { SCROLL_AWAY } from '../use-scrolled.ts';
import { STARTER_QUESTIONS } from '../starter.tsx';

const LABEL = 'שיחה עם מנש, העוזר של האתר';

beforeEach(() => {
  const access = { state: 'active', member: true, admin: true, grants: [] };
  vi.spyOn(catalog, 'useCatalogSnapshot').mockReturnValue({ access } as unknown as CatalogState);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  globalThis.scrollY = 0;
});

function scrollTo(y: number): void {
  act(() => {
    globalThis.scrollY = y;
    globalThis.dispatchEvent(new Event('scroll'));
  });
}

describe('the floating מנש button', () => {
  it('shrinks while the page is scrolled down and grows back at the top', () => {
    render(<AssistantLauncher />);
    const button = screen.getByRole('button', { name: LABEL });
    expect(button.hasAttribute('data-compact')).toBe(false);
    scrollTo(SCROLL_AWAY + 1);
    expect(button.hasAttribute('data-compact')).toBe(true);
    scrollTo(0);
    expect(button.hasAttribute('data-compact')).toBe(false);
  });

  it('asks the page for room at its end only while it shows', () => {
    const { unmount } = render(<AssistantLauncher />);
    expect(document.documentElement.dataset.assistantLauncher).toBe('');
    unmount();
    expect(document.documentElement.dataset.assistantLauncher).toBeUndefined();
  });

  it('opens a chat that greets and offers questions to start from', () => {
    const asker = vi.fn(() => Promise.resolve({ ok: true as const, text: 'אין כרגע' }));
    render(<AssistantLauncher asker={asker} />);
    // The phone dialog is closed in jsdom, so its contents count as hidden.
    expect(screen.getByText(/שלום, אני מנש/u)).toBeDefined();
    const first = STARTER_QUESTIONS[0];
    fireEvent.click(screen.getByRole('button', { name: first, hidden: true }));
    // A first question carries no earlier turns.
    expect(asker).toHaveBeenCalledWith(first, []);
  });
});
