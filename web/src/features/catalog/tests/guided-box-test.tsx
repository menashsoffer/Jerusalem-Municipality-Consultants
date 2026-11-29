import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { CatalogBrowser } from '../components/catalog-browser.tsx';
import { filterCatalog } from '../../../catalog-filter.ts';
import { emptyFilters } from '../model/filters.ts';
import { manyState, state, suppliers } from './fixture.ts';

const TODAY = '2026-11-16';

function Probe() {
  const location = useLocation();
  return <output data-testid="url">{location.pathname + location.search}</output>;
}

function page(value = state()) {
  render(
    <MemoryRouter initialEntries={['/catalog']}>
      <Routes>
        <Route path="/supplier/:id" element={<p>דף ספק</p>} />
        <Route path="*" element={<CatalogBrowser state={value} today={TODAY} />} />
      </Routes>
      <Probe />
    </MemoryRouter>,
  );
  return screen.getByRole('combobox');
}

const url = () => screen.getByTestId('url').textContent;

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe('guided box', () => {
  it('opens grouped suggestions with a polite count', async () => {
    const box = page();
    await userEvent.type(box, 'אגף');
    expect(box.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('group', { name: 'יחידות' })).toBeDefined();
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
    const count = screen.getAllByRole('option').length;
    expect(screen.getByText(`${String(count)} הצעות`).getAttribute('role')).toBe('status');
  });

  it('controls its listbox and caps a group at four options', async () => {
    const box = page(manyState());
    const list = screen.getByRole('listbox', { hidden: true });
    expect(box.getAttribute('aria-controls')).toBe(list.id);
    await userEvent.type(box, 'ספק דמה');
    expect(
      within(screen.getByRole('group', { name: 'ספקים' })).getAllByRole('option'),
    ).toHaveLength(4);
  });

  it('moves the active option with the arrows and closes with Escape', async () => {
    const box = page();
    await userEvent.type(box, 'ה');
    const options = screen.getAllByRole('option');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(options[1]?.id);
    await userEvent.keyboard('{ArrowUp}');
    expect(box.getAttribute('aria-activedescendant')).toBe(options[0]?.id);
    await userEvent.keyboard('{Escape}');
    expect(box.getAttribute('aria-expanded')).toBe('false');
    expect((box as HTMLInputElement).value).toBe('ה');
  });

  it('sets cat for an active category option', async () => {
    const box = page();
    await userEvent.type(box, 'הנדסה');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(url()).toBe('/catalog?cat=root');
    expect(screen.getAllByRole('link', { name: /^פרטי ספק:/ })).toHaveLength(1);
  });

  it('maps a sub-category option to its parent', async () => {
    page();
    await userEvent.type(screen.getByRole('combobox'), 'כבישים');
    const [first] = screen.getAllByRole('option');
    if (!first) throw Error('no suggestion');
    await userEvent.click(first);
    expect(url()).toBe('/catalog?cat=root');
  });

  it('opens the supplier page for an active supplier option', async () => {
    const box = page();
    await userEvent.type(box, 'ספק אחר');
    const supplierOption = screen.getByRole('option', { name: /ספק אחר/u });
    await userEvent.click(supplierOption);
    expect(url()).toBe('/supplier/other');
  });

  it('sets unit for an active unit option', async () => {
    const box = page();
    await userEvent.type(box, 'אגף ב');
    const group = screen.getByRole('group', { name: 'יחידות' });
    const [option] = within(group).getAllByRole('option');
    if (!option) throw Error('no unit option');
    await userEvent.click(option);
    expect(url()).toBe('/catalog?unit=u2');
  });

  it('sets q on Enter with no active option and keeps the free-text results', async () => {
    const box = page();
    await userEvent.type(box, 'שם קודם{Enter}');
    expect(url()).toBe(`/catalog?${new URLSearchParams({ q: 'שם קודם' }).toString()}`);
    const expected = filterCatalog(suppliers(), { ...emptyFilters(TODAY), query: 'שם קודם' });
    expect(screen.getAllByRole('link', { name: /^פרטי ספק:/ })).toHaveLength(expected.length);
  });
});
