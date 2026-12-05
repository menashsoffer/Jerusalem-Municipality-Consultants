import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import * as apiData from '../../../data/api.ts';
import * as data from '../../../data/rpc.ts';
import { AnswerPills } from '../components/answer-pills.tsx';
import { CatalogBrowser } from '../components/catalog-browser.tsx';
import { GuidedUnit } from '../components/guided-unit.tsx';
import { MoreFilters } from '../components/more-filters.tsx';
import { state, suppliers } from './fixture.ts';
import type { CatalogState } from '../../../data/snapshot.ts';

const TODAY = '2026-11-16';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

/** Three suppliers in category "הנדסה": two in unit א, one in unit ב and one with no unit. */
function threeUnits(): CatalogState {
  const [first, other] = suppliers();
  const member = first?.memberships[0];
  const category = member?.categories;
  if (!first || !other || !member || !category) throw Error('missing fixture');
  const second = other.memberships[0];
  if (!second) throw Error('missing fixture');
  const inUnitB = { ...other, memberships: [{ ...second, categories: category }] };
  const twin = { ...first, id: 'twin', name: 'תאום', searchNames: ['תאום'] };
  const registryOnly = {
    ...first,
    id: 'bare',
    name: 'בלי יחידה',
    searchNames: ['בלי יחידה'],
    memberships: [{ ...member, registryId: 'r9', registry: 'מאגר ט', unitId: null, unit: '' }],
  };
  return { ...state(), suppliers: [first, twin, inUnitB, registryOnly] };
}

function Probe() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}

function open(address: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/catalog',
        element: (
          <>
            <CatalogBrowser state={threeUnits()} today={TODAY} />
            <Probe />
          </>
        ),
      },
      { path: '/supplier/:id', element: <p>דף ספק</p> },
    ],
    { initialEntries: [address] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

function where(): string {
  return screen.getByTestId('where').textContent;
}

function rows(): (string | null)[] {
  return screen
    .queryAllByRole('link', { name: /^פרטי ספק:/ })
    .map((link) => link.getAttribute('href'));
}

const ENTRIES = [
  { key: 'u1', label: 'אגף א', count: 3 },
  { key: 'u2', label: 'אגף ב', count: 1 },
];

describe('GuidedUnit my unit', () => {
  it('lists the user unit first with a visible mark, not pressed', () => {
    render(<GuidedUnit entries={ENTRIES} selected="" onSelect={vi.fn()} myUnitId="u2" />);
    const buttons = within(screen.getByRole('group', { name: 'באיזו יחידה?' })).getAllByRole(
      'button',
    );
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect(buttons[1]?.getAttribute('aria-label')).toBe('אגף ב, היחידה שלי, 1 ספקים');
    const mine = screen.getByRole('button', { name: /היחידה שלי/u });
    expect(within(mine).getByText('היחידה שלי')).toBeDefined();
    expect(buttons[2]?.getAttribute('aria-label')).toBe('אגף א, 3 ספקים');
  });

  it.each([null, 'zz'])('keeps the order and shows no mark for unit %s', (myUnitId) => {
    render(<GuidedUnit entries={ENTRIES} selected="" onSelect={vi.fn()} myUnitId={myUnitId} />);
    expect(screen.queryByText('היחידה שלי')).toBeNull();
    const labels = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(labels.slice(1)).toEqual(['אגף א, 3 ספקים', 'אגף ב, 1 ספקים']);
  });

  it('records the results search once on Enter', async () => {
    const spy = vi.spyOn(apiData, 'api').mockResolvedValue(null);
    vi.spyOn(data, 'identity').mockRejectedValue(new Error('x'));
    open('/catalog?all=1');
    await userEvent.type(screen.getByRole('searchbox', { name: 'חיפוש ספקים' }), 'תאום{Enter}');
    expect(spy.mock.calls.filter(([call]) => call.path === 'overview/search')).toHaveLength(1);
    vi.restoreAllMocks();
  });
});

describe('GuidedUnit', () => {
  it('shows a pressed "לא משנה" and one button per entry with its count in the name', () => {
    render(<GuidedUnit entries={ENTRIES} selected="" onSelect={vi.fn()} />);
    const group = screen.getByRole('group', { name: 'באיזו יחידה?' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect(buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
      'לא משנה',
      'אגף א, 3 ספקים',
      'אגף ב, 1 ספקים',
    ]);
  });

  it('marks the selected entry and reports presses', async () => {
    const onSelect = vi.fn();
    render(<GuidedUnit entries={ENTRIES} selected="u2" onSelect={onSelect} />);
    expect(
      screen.getByRole('button', { name: 'אגף ב, 1 ספקים' }).getAttribute('aria-pressed'),
    ).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'לא משנה' }));
    expect(onSelect).toHaveBeenCalledWith('');
  });
});

describe('AnswerPills', () => {
  it('shows one pill per answer and reports which ✕ was pressed', async () => {
    const remove = vi.fn();
    const answers = [
      { key: 'category', text: 'חשמל ותאורה' },
      { key: 'unit', text: 'אגף א' },
    ] as const;
    render(<AnswerPills answers={[...answers]} remove={remove} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'הסרת התשובה אגף א' }));
    expect(remove).toHaveBeenCalledWith('unit');
  });

  it('renders nothing without answers', () => {
    render(<AnswerPills answers={[]} remove={vi.fn()} />);
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('MoreFilters', () => {
  it('toggles aria-expanded and shows the panel only when open', async () => {
    render(
      <MoreFilters count={2}>
        <p>המסננים</p>
      </MoreFilters>,
    );
    const button = screen.getByRole('button', { name: 'עוד מסננים (2)' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('המסננים')).toBeNull();
    await userEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('המסננים')).toBeDefined();
  });
});

describe('guided unit question on the results page', () => {
  it('lists units by count, with the registry name for a supplier with no unit', () => {
    open('/catalog?cat=root');
    const group = screen.getByRole('group', { name: 'באיזו יחידה?' });
    const names = within(group)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(names).toEqual(['לא משנה', 'אגף א, 2 ספקים', 'אגף ב, 1 ספקים', 'מאגר ט, 1 ספקים']);
    expect(screen.getByRole('button', { name: 'לא משנה' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(rows()).toHaveLength(4);
  });

  it('narrows the rows and the address when a unit is pressed, and clears it on a second press', async () => {
    open('/catalog?cat=root');
    await userEvent.click(screen.getByRole('button', { name: 'אגף א, 2 ספקים' }));
    expect(where()).toBe('/catalog?cat=root&unit=u1');
    expect(
      screen.getByRole('button', { name: 'אגף א, 2 ספקים' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(rows()).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'אגף א, 2 ספקים' }));
    expect(where()).toBe('/catalog?cat=root');
    expect(rows()).toHaveLength(4);
  });

  it('answers a registry with no unit through the registry filter, not the address', async () => {
    open('/catalog?cat=root');
    await userEvent.click(screen.getByRole('button', { name: 'מאגר ט, 1 ספקים' }));
    expect(where()).toBe('/catalog?cat=root');
    expect(rows()).toHaveLength(1);
  });

  it('removes pills: the unit alone, then the category with the unit', async () => {
    open('/catalog?cat=root&unit=u1');
    await userEvent.click(screen.getByRole('button', { name: 'הסרת התשובה אגף א' }));
    expect(where()).toBe('/catalog?cat=root');
    await userEvent.click(screen.getByRole('button', { name: 'הסרת התשובה הנדסה' }));
    expect(where()).toBe('/catalog');
    expect(screen.getByRole('heading', { name: 'מה אתה מחפש?' })).toBeDefined();
  });

  it('removes the category pill together with the unit in one step', async () => {
    open('/catalog?cat=root&unit=u1');
    await userEvent.click(screen.getByRole('button', { name: 'הסרת התשובה הנדסה' }));
    expect(where()).toBe('/catalog');
    expect(screen.getByRole('heading', { name: 'מה אתה מחפש?' })).toBeDefined();
  });

  it('restores text, category and unit from the address and ignores unknown ids', () => {
    open('/catalog?q=תאום&cat=root&unit=u1');
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('תאום');
    const pills = screen.getByRole('list', { name: 'התשובות שנבחרו' });
    expect(
      within(pills)
        .getAllByRole('listitem')
        .map((li) => li.firstChild?.textContent),
    ).toEqual(['תאום', 'הנדסה', 'אגף א']);
    expect(rows()).toHaveLength(1);
    cleanup();
    sessionStorage.clear();
    open('/catalog?q=תאום&cat=nope&unit=nope');
    const unknown = screen.getByRole('list', { name: 'התשובות שנבחרו' });
    expect(within(unknown).getAllByRole('listitem')).toHaveLength(1);
    expect(where()).toBe('/catalog?q=%D7%AA%D7%90%D7%95%D7%9D');
  });

  it('hides the detailed filters behind "עוד מסננים"', async () => {
    open('/catalog?cat=root');
    const button = screen.getByRole('button', { name: 'עוד מסננים' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('combobox', { name: 'מאגר' })).toBeNull();
    await userEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('combobox', { name: 'מאגר' })).toBeDefined();
  });

  it('keeps category, unit and rows on the way back from a supplier page', async () => {
    const router = open('/catalog?cat=root');
    await userEvent.click(screen.getByRole('button', { name: 'אגף א, 2 ספקים' }));
    await router.navigate('/supplier/x');
    expect(await screen.findByText('דף ספק')).toBeDefined();
    await router.navigate(-1);
    expect(await screen.findByRole('group', { name: 'באיזו יחידה?' })).toBeDefined();
    expect(where()).toBe('/catalog?cat=root&unit=u1');
    expect(rows()).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: 'אגף א, 2 ספקים' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('announces the new count in one live region that is not remounted', async () => {
    open('/catalog?cat=root');
    const message = (text: string) => screen.getByText(text, { selector: '[role="status"]' });
    const before = message('4 ספקים מתאימים');
    await userEvent.click(screen.getByRole('button', { name: 'אגף א, 2 ספקים' }));
    expect(message('2 ספקים מתאימים')).toBe(before);
    expect(before.getAttribute('aria-atomic')).toBe('true');
  });

  it('keeps the results when the box is emptied with no answer left', async () => {
    open('/catalog?q=תאום');
    await userEvent.clear(screen.getByRole('searchbox'));
    expect(where()).toBe('/catalog?all=1');
    expect(rows()).toHaveLength(4);
  });
});
