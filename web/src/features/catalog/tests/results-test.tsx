import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { Results } from '../components/results.tsx';
import type { FallbackContext } from '../components/no-results.tsx';
import { suppliers } from './fixture.ts';

afterEach(cleanup);
const TODAY = '2026-11-16';

function context(over: Partial<FallbackContext['search']>, extra = {}): FallbackContext {
  return {
    search: { q: '', cat: '', unit: '', all: false, ...over },
    all: suppliers(),
    categories: [{ id: 'cat-x', name: 'ניקיון משרדים' }],
    apply: vi.fn(),
    ...extra,
  };
}
function show(list: ReturnType<typeof suppliers>, fallback: FallbackContext, reset = vi.fn()) {
  render(
    <MemoryRouter>
      <Results suppliers={list} today={TODAY} reset={reset} fallback={fallback} />
    </MemoryRouter>,
  );
}

describe('results heading', () => {
  it('reads "N ספקים מתאימים", and adds "מתוך M בתחום" for a chosen category', () => {
    show(suppliers(), context({}));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('2 ספקים מתאימים');
    cleanup();
    const [first] = suppliers();
    const cat = first?.memberships[0]?.categories[0];
    if (!first || !cat) throw Error('missing fixture');
    show([first], context({ cat: cat.parentCategoryId ?? cat.categoryId }));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(
      /^1 ספקים מתאימים מתוך \d+ בתחום$/u,
    );
  });
});

describe('no-result block', () => {
  it('says the unit was dropped and applies the state without the unit', async () => {
    const [first] = suppliers();
    const cat = first?.memberships[0]?.categories[0];
    if (!cat) throw Error('missing fixture');
    const id = cat.parentCategoryId ?? cat.categoryId;
    const fallback = context({ cat: id, unit: 'u2' });
    show([], fallback);
    expect(screen.getByText(/אין ספקים ביחידה/u)).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'הצגת ספקי התחום' }));
    expect(fallback.apply).toHaveBeenCalledWith({ q: '', cat: id, unit: '', all: false });
  });

  it('offers nearest categories for free text', async () => {
    const fallback = context({ q: 'ניקיון' });
    show([], fallback);
    await userEvent.click(screen.getByRole('button', { name: 'ניקיון משרדים' }));
    expect(fallback.apply).toHaveBeenCalledWith({ q: '', cat: 'cat-x', unit: '', all: false });
  });

  it('links to all suppliers when nothing is near', async () => {
    const reset = vi.fn();
    show([], context({ q: 'zzz' }), reset);
    await userEvent.click(screen.getByRole('button', { name: 'לכל הספקים' }));
    expect(reset).toHaveBeenCalled();
  });
});
