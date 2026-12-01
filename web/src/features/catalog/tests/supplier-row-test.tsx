import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from '@testing-library/user-event';
import { replaceShortlist, shortlistIds } from '../../../lib/shortlist.ts';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import type { Supplier } from '../../../catalog-model.ts';
import { SupplierRow } from '../components/supplier-row.tsx';
import { suppliers } from './fixture.ts';

const TODAY = '2026-11-16';
afterEach(() => {
  cleanup();
  replaceShortlist([]);
});
const ID = '10000000-0000-4000-8000-0000000000aa';

function Probe() {
  const location = useLocation();
  return (
    <>
      <output>{JSON.stringify(location.state)}</output>
      <output data-testid="path">{location.pathname}</output>
    </>
  );
}
function row(over: (s: Supplier) => Supplier = (s) => s) {
  const [first] = suppliers();
  if (!first) throw Error('missing fixture');
  const supplier = over(first);
  render(
    <MemoryRouter>
      <ul>
        <SupplierRow supplier={supplier} today={TODAY} deferred={false} />
      </ul>
      <Probe />
    </MemoryRouter>,
  );
  return supplier;
}
function withMember(over: Partial<Supplier['memberships'][number]>) {
  return (s: Supplier): Supplier => {
    const [m] = s.memberships;
    if (!m) throw Error('missing membership');
    return { ...s, memberships: [{ ...m, ...over }] };
  };
}

describe('SupplierRow', () => {
  it('links the name to the supplier page with fromCatalog state', async () => {
    const s = row();
    const link = screen.getByRole('link', { name: `פרטי ספק: ${s.name}` });
    expect(link.getAttribute('href')).toBe(`/supplier/${encodeURIComponent(s.id)}`);
    link.click();
    expect(await screen.findByText('{"fromCatalog":true}')).toBeDefined();
  });

  it('shows at most two parent category names', () => {
    row(
      withMember({
        categories: ['a', 'b', 'c'].map((id) => ({
          categoryId: id,
          categoryName: id,
          parentCategoryId: id,
          parentCategoryName: `אב ${id}`,
        })),
      }),
    );
    expect(screen.getByText('אב a')).toBeDefined();
    expect(screen.getByText('אב b')).toBeDefined();
    expect(screen.queryByText('אב c')).toBeNull();
  });

  it('shows the unit, "ועוד N" for more, and the registry when there is no unit', () => {
    row((s) => {
      const [m] = s.memberships;
      if (!m) throw Error('missing membership');
      return {
        ...s,
        memberships: [
          { ...m, unitId: 'u1', unit: 'אגף א' },
          { ...m, unitId: 'u2', unit: 'אגף ב' },
          { ...m, unitId: null, unit: '', registry: 'מאגר ג' },
        ],
      };
    });
    expect(screen.getByText(/רשום אצל/u).textContent).toContain('אגף א');
    expect(screen.getByText(/רשום אצל/u).textContent).toContain('ועוד 2');
    cleanup();
    row(withMember({ unitId: null, unit: '', registry: 'מאגר ג' }));
    expect(screen.getByText(/רשום אצל/u).textContent).toContain('מאגר ג');
  });

  it('shows עד for a future date, פג for a past one, and nothing without a date', () => {
    row(withMember({ validUntil: '2027-01-02' }));
    expect(screen.getByText(/עד/u).textContent).toContain('02.01.2027');
    cleanup();
    row(withMember({ validUntil: '2020-01-02' }));
    expect(screen.getByText(/פג/u).textContent).toContain('02.01.2020');
    cleanup();
    row(withMember({ validUntil: null }));
    expect(screen.queryByText(/ · (עד|פג)/u)).toBeNull();
  });

  it('shows the inactive badge only for an inactive supplier', () => {
    row();
    expect(screen.queryByText('לא פעיל')).toBeNull();
    cleanup();
    row((s) => ({ ...s, inactive: { reason: 'x', source: null, changedOn: null } }));
    expect(screen.getByText('לא פעיל')).toBeDefined();
  });

  it('shows venue facts as a second line only for a venue', () => {
    row((s) => ({ ...s, venue: null }));
    expect(screen.queryByText(/קיבולת/u)).toBeNull();
    cleanup();
    row((s) => ({
      ...s,
      venue: {
        capacity: 300,
        capacity_text: '300',
        hall_size: null,
        stage_size: null,
        screen: null,
        sound: null,
        lighting: null,
        survey_year: null,
      },
    }));
    expect(screen.getByText(/קיבולת: 300/u)).toBeDefined();
  });

  it('adds the supplier and goes straight to the request, with no amount step', async () => {
    const s = row((x) => ({ ...x, id: ID }));
    const add = screen.getByRole('button', { name: `הוספת ${s.name} לבקשה` });
    expect(add.getAttribute('aria-pressed')).toBe('false');
    expect(add.textContent).toBe('+ לבקשה');
    await userEvent.click(add);
    expect(shortlistIds()).toEqual([ID]);
    expect(screen.getByTestId('path').textContent).toBe('/engagement');
  });

  it('takes a supplier that is already in out of the request and stays on the catalog', async () => {
    replaceShortlist([ID]);
    const s = row((x) => ({ ...x, id: ID }));
    const added = screen.getByRole('button', { name: new RegExp(s.name, 'u') });
    expect(added.getAttribute('aria-pressed')).toBe('true');
    expect(added.textContent).toBe('נוסף ✓');
    await userEvent.click(added);
    expect(shortlistIds()).toEqual([]);
    expect(screen.getByTestId('path').textContent).toBe('/');
  });
});
