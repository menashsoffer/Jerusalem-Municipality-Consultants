// The quick search in the top bar (navigation-spec-he.md 3.1): Enter, the `/` key, the catalog.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';

import { QuickSearch } from '../nav/quick-search.tsx';

afterEach(cleanup);

function Catalog() {
  const { search } = useLocation();
  return <h1>{new URLSearchParams(search).get('q')}</h1>;
}

function at(path: string, hidden = false) {
  const element = (
    <>
      <QuickSearch hidden={hidden} />
      <textarea aria-label="הערה" />
    </>
  );
  const router = createMemoryRouter(
    [
      { path, element },
      { path: '/catalog', element: <Catalog /> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
}

function field(): HTMLElement {
  const [first] = screen.getAllByRole('searchbox', { name: 'חיפוש מהיר של ספק' });
  if (!first) throw new Error('no quick search field');
  return first;
}

describe('quick search', () => {
  it('opens the catalog with the query in the address', async () => {
    at('/x');
    const input = field();
    fireEvent.change(input, { target: { value: '  ניקיון גנים ' } });
    fireEvent.submit(input.closest('form') ?? input);
    expect(await screen.findByRole('heading', { name: 'ניקיון גנים' })).toBeDefined();
  });

  it('stays put on an empty query', () => {
    at('/x');
    fireEvent.submit(field().closest('form') ?? field());
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('focuses the field on "/" but not while typing in another field', () => {
    at('/x');
    const note = screen.getByRole('textbox', { name: 'הערה' });
    note.focus();
    fireEvent.keyDown(note, { key: '/' });
    expect(document.activeElement).toBe(note);
    fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).toBe(field());
  });

  it('leaves the slot empty on the catalog, which has its own search', () => {
    at('/catalog-like', true);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(document.querySelector('[data-slot="quick-search"]')).not.toBeNull();
  });
});
