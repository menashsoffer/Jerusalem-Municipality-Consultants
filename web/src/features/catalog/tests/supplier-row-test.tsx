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

const unitCell = () => screen.getByText(/רשום אצל/u).parentElement?.textContent;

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
    expect(unitCell()).toBe('רשום אצל אגף א ועוד 2');
    cleanup();
    row(withMember({ unitId: null, unit: '', registry: 'מאגר ג' }));
    expect(unitCell()).toBe('רשום אצל מאגר ג');
  });

  it('says in every row whether the registration is in force', () => {
    const cases: [Partial<Supplier['memberships'][number]>, string][] = [
      [{ validUntil: '2027-01-02' }, 'עד 02.01.2027'],
      [{ validUntil: '2020-01-02' }, 'פג 02.01.2020'],
      [{ validFrom: '2027-01-02', validUntil: '2028-01-02' }, 'מ-02.01.2027'],
      [{ validUntil: null }, 'אין תאריך תוקף'],
      [{ validUntil: '2027-01-02', registryClosed: true }, 'המאגר סגור'],
    ];
    for (const [over, words] of cases) {
      row(withMember({ validFrom: null, registryClosed: false, ...over }));
      expect(screen.getByRole('listitem').textContent).toContain(words);
      cleanup();
    }
  });

  it('names the registry whose date is shown', () => {
    row((s) => {
      const [m] = s.memberships;
      if (!m) throw Error('missing membership');
      const at = { ...m, unitId: null, registryClosed: false, validFrom: null };
      return {
        ...s,
        memberships: [
          { ...at, registry: 'מאגר ישן', validUntil: '2020-01-02' },
          { ...at, registry: 'מאגר חדש', validUntil: '2027-01-02' },
        ],
      };
    });
    expect(unitCell()).toBe('רשום אצל מאגר חדש ועוד 1');
    expect(screen.getByRole('listitem').textContent).toContain('עד 02.01.2027');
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
