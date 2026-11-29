import { act, cleanup, render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Layout } from '../layout.tsx';
import { getScrollKey } from '../scroll-key.ts';
import { SupplierAreaLayout } from '../supplier-area-layout.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Page() {
  return <h1>עמוד</h1>;
}

function setup(layout: () => React.JSX.Element) {
  const scrollTo = vi.fn();
  window.scrollTo = scrollTo;
  const router = createMemoryRouter(
    [{ path: '/', Component: layout, children: [{ path: '*', Component: Page }] }],
    { initialEntries: ['/a'] },
  );
  render(<RouterProvider router={router} />);
  return { router, scrollTo };
}

function scrollY(value: number) {
  Object.defineProperty(window, 'scrollY', { value, configurable: true });
}

describe('getScrollKey', () => {
  it('joins the path and the search, so another search is another key', () => {
    expect(getScrollKey({ pathname: '/catalog', search: '?q=a' })).toBe('/catalog?q=a');
    expect(getScrollKey({ pathname: '/catalog', search: '?q=b' })).not.toBe('/catalog?q=a');
    expect(getScrollKey({ pathname: '/x', search: '' })).toBe('/x');
  });
});

describe.each([
  ['the staff layout', Layout],
  ['the supplier area layout', SupplierAreaLayout],
])('%s', (_name, layout) => {
  it('starts a new navigation at the top', async () => {
    const { router, scrollTo } = setup(layout);
    scrollTo.mockClear();
    await act(() => router.navigate('/b'));
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it('restores the saved position on back', async () => {
    const { router, scrollTo } = setup(layout);
    scrollY(500);
    await act(() => router.navigate('/b'));
    scrollY(0);
    scrollTo.mockClear();
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/a');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 500);
  });

  it('keys positions by address, so a new visit to the same address restores it too', async () => {
    const { router, scrollTo } = setup(layout);
    scrollY(300);
    await act(() => router.navigate('/b'));
    scrollY(0);
    scrollTo.mockClear();
    // A new history entry has a new location.key; only the address-based key finds the position.
    await act(() => router.navigate('/a'));
    expect(scrollTo).toHaveBeenLastCalledWith(0, 300);
  });
});
