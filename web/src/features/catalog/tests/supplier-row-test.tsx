import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import type { Supplier } from '../../../catalog-model.ts';
import { SupplierRow } from '../components/supplier-row.tsx';
import { suppliers } from './fixture.ts';

const TODAY = '2026-11-16';
afterEach(cleanup);

function Probe() {
  return <output data-testid="state">{JSON.stringify(useLocation().state)}</output>;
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
});
