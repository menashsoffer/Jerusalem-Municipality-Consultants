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

  it('does not throw on back with no saved position', async () => {
    const { router } = setup(layout);
    await act(() => router.navigate('/b'));
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/a');
  });
});
