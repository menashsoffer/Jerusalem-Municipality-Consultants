import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import * as data from '../../../data/api.ts';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { CatalogBrowser } from '../components/catalog-browser.tsx';
import { manyState, state, suppliers } from './fixture.ts';
import { filterCatalog } from '../../../catalog-filter.ts';
import { emptyFilters } from '../model/filters.ts';

const TODAY = '2026-11-16';

function Probe() {
  const location = useLocation();
  return <output data-testid="url">{location.pathname + location.search}</output>;
}

function page(entry = '/catalog') {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <CatalogBrowser state={state()} today={TODAY} />
      <Probe />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe('opening screen', () => {
  it('shows the heading and category buttons named with their counts', () => {
    page();
    expect(screen.getByRole('heading', { name: 'מה אתה מחפש?' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'הנדסה, 1 ספקים' })).toBeDefined();
    expect(screen.getByRole('combobox')).toBeDefined();
  });

  it('goes to the full list with all=1', async () => {
    page();
    const total = filterCatalog(suppliers(), emptyFilters(TODAY)).length;
    await userEvent.click(screen.getByRole('button', { name: `לכל ${String(total)} הספקים` }));
    expect(screen.getByTestId('url').textContent).toBe('/catalog?all=1');
    expect(screen.getAllByRole('link', { name: /^פרטי ספק:/ })).toHaveLength(total);
  });

  it('sets cat when a category button is pressed', async () => {
    page();
    await userEvent.click(screen.getByRole('button', { name: 'הנדסה, 1 ספקים' }));
    expect(screen.getByTestId('url').textContent).toBe('/catalog?cat=root');
    expect(screen.queryByRole('heading', { name: 'מה אתה מחפש?' })).toBeNull();
  });

  it('shows twelve categories, then all of them in place after "עוד 5 תחומים"', async () => {
    const value = state();
    const [first] = value.suppliers;
    const member = first?.memberships[0];
    if (!first || !member) throw Error('missing fixture');
    const categories = Array.from({ length: 17 }, (_, i) => ({
      categoryId: `k${String(i)}`,
      categoryName: `תחום ${String(i)}`,
      parentCategoryId: null,
      parentCategoryName: '',
    }));
    const many = { ...first, memberships: [{ ...member, categories }] };
    render(
      <MemoryRouter initialEntries={['/catalog']}>
        <CatalogBrowser state={{ ...value, suppliers: [many] }} today={TODAY} />
      </MemoryRouter>,
    );
    const names = () => screen.getAllByRole('button', { name: /, 1 ספקים$/u });
    expect(names()).toHaveLength(12);
    await userEvent.click(screen.getByRole('button', { name: 'עוד 5 תחומים' }));
    expect(names()).toHaveLength(17);
    expect(screen.queryByRole('button', { name: 'עוד 5 תחומים' })).toBeNull();
  });

  it('orders the twelve largest categories by count, largest first', () => {
    render(
      <MemoryRouter initialEntries={['/catalog']}>
        <CatalogBrowser state={manyState()} today={TODAY} />
      </MemoryRouter>,
    );
    const names = screen.getAllByRole('button', { name: /^תחום \d+, \d+ ספקים$/u });
    const expected = Array.from(
      { length: 12 },
      (_, i) => `תחום ${String(i)}, ${String(13 - i)} ספקים`,
    );
    expect(names.map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual(
      expected,
    );
    expect(screen.queryByRole('button', { name: 'תחום 12, 1 ספקים' })).toBeNull();
  });

  it('shows the results for filters handed over in the router state', () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/catalog', state: { registry: 'r2' } }]}>
        <CatalogBrowser state={state()} today={TODAY} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('heading', { name: 'מה אתה מחפש?' })).toBeNull();
    expect(screen.getAllByRole('link', { name: /^פרטי ספק:/ })).toHaveLength(1);
  });

  describe('popular searches and the search count', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function mockRpc(home: () => Promise<unknown>) {
      return vi.spyOn(data, 'api').mockImplementation(({ path }) => {
        if (path === 'overview/home') return home();
        return Promise.resolve(null);
      });
    }

    it('shows the first four terms and a press searches', async () => {
      const terms = ['ספק', 'א', 'ב', 'ג', 'ד', 'ה'].map((term) => ({ term, count: 1 }));
      mockRpc(() => Promise.resolve({ popular_searches: terms }));
      page();
      const group = await screen.findByRole('region', { name: 'חיפושים נפוצים' });
      expect(within(group).getAllByRole('button')).toHaveLength(4);
      await userEvent.click(within(group).getByRole('button', { name: 'ספק' }));
      expect(screen.getByTestId('url').textContent).toBe(`/catalog?q=${encodeURIComponent('ספק')}`);
      expect(screen.getByRole('searchbox', { name: 'חיפוש ספקים' })).toHaveProperty('value', 'ספק');
      expect(screen.getAllByRole('link', { name: /^פרטי ספק:/ }).length).toBeGreaterThan(0);
    });

    it.each([
      ['empty', () => Promise.resolve({ popular_searches: [] })],
      ['rejected', () => Promise.reject(new Error('down'))],
    ])('hides the group when the list is %s', async (_name, home) => {
      const spy = mockRpc(home);
      page();
      await waitFor(() => {
        expect(spy).toHaveBeenCalled();
      });
      expect(screen.queryByRole('region', { name: 'חיפושים נפוצים' })).toBeNull();
      expect(screen.getByRole('heading', { name: 'מה אתה מחפש?' })).toBeDefined();
    });

    it('records a typed term once on Enter and not a blank one', async () => {
      const spy = mockRpc(() => Promise.resolve({}));
      page();
      const box = screen.getByRole('combobox');
      await userEvent.type(box, '   {Enter}');
      const records = () => spy.mock.calls.filter(([call]) => call.path === 'overview/search');
      expect(records()).toHaveLength(0);
      await userEvent.clear(box);
      await userEvent.type(box, 'הנדסה{Enter}');
      expect(records()).toHaveLength(1);
      expect(records()[0]?.[0].body).toEqual({ query: 'הנדסה' });
    });
  });

  it.each(['?q=ספק', '?cat=root', '?unit=u1', '?all=1'])(
    'shows the results, not the opening screen, for %s',
    (search) => {
      page(`/catalog${search}`);
      expect(screen.queryByRole('heading', { name: 'מה אתה מחפש?' })).toBeNull();
      expect(screen.getByRole('searchbox', { name: 'חיפוש ספקים' })).toBeDefined();
    },
  );
});
