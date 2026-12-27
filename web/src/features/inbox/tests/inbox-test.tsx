import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import type { Inbox as InboxData, InboxItem } from '../api/inbox.ts';
import { INBOX_TYPES } from '../api/inbox.ts';
import { Inbox } from '../components/inbox.tsx';

afterEach(cleanup);

const item = (over: Partial<InboxItem>): InboxItem => ({
  type: 'identifier',
  id: '1',
  name: 'יועץ דמה',
  what: 'company',
  value: '512345678',
  source: 'companies_registrar',
  since: '2026-10-12T06:00:00+00:00',
  ...over,
});
const show = (inbox: InboxData | null) =>
  render(
    <MemoryRouter>
      <Inbox inbox={inbox} />
    </MemoryRouter>,
  );
const rows = () => within(screen.getByRole('list', { name: 'פריטים שממתינים' }));

describe('the inbox', () => {
  it('says what waits, from where and since when, and links to the deciding screen', () => {
    show({ types: [...INBOX_TYPES], items: [item({})] });
    const row = rows().getByRole('listitem');
    expect(row.textContent).toBe(
      'יועץ דמהמזהה ספקמספר חברה 512345678רשם החברות · ממתין מ-12.10.2026',
    );
    expect(within(row).getByRole('link', { name: 'יועץ דמה' }).getAttribute('href')).toBe(
      '/identifiers',
    );
  });

  it.each<[Partial<InboxItem>, string, string]>([
    [{ type: 'kind', what: 'company', source: 'strong' }, 'לסווג כחברה', '/identifiers'],
    [{ type: 'category', value: 'ייעוץ' }, 'קטגוריה חדשה תחת ייעוץ', '/categories'],
    [{ type: 'category', value: null, source: null }, 'קטגוריה חדשה', '/categories'],
    [
      { type: 'threshold', name: '2027-01-16', value: '171000' },
      'פטור ממכרז עד 171,000 ₪',
      '/thresholds',
    ],
    [
      { type: 'link', what: 'pending', value: 'דנה כהן' },
      'דנה כהן · מבקש להיכנס לאזור האישי',
      '/supplier-links',
    ],
    [{ type: 'link', what: 'active', value: null }, 'שויך אוטומטית, לבדיקה', '/supplier-links'],
    [
      { type: 'document', what: 'insurance', value: '2027-12-31' },
      'אישור קיום ביטוחים · בתוקף עד 31.12.2027',
      '/supplier-links',
    ],
    [{ type: 'access', what: 'sign_up', value: 'אגף 1' }, 'הרשמה לאתר · אגף 1', '/users'],
    [{ type: 'access', name: null, what: 'details', value: null }, 'עדכון פרטים', '/users'],
  ])('words %o', (over, proposal, to) => {
    show({ types: [...INBOX_TYPES], items: [item(over)] });
    expect(rows().getByText(proposal)).toBeDefined();
    expect(rows().getByRole('link').getAttribute('href')).toBe(to);
  });

  it('filters by type, with a count beside each type that waits', () => {
    const kind = item({ type: 'kind', id: '2', name: 'שני' });
    show({ types: [...INBOX_TYPES], items: [item({}), kind] });
    const filters = within(screen.getByRole('list', { name: 'סינון לפי סוג' }));
    expect(filters.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'הכל 2',
      'מזהי ספקים 1',
      'סוגי ספקים 1',
    ]);
    fireEvent.click(filters.getByRole('button', { name: 'סוגי ספקים 1' }));
    expect(rows().getAllByRole('link')).toHaveLength(1);
    expect(rows().getByRole('link', { name: 'שני' })).toBeDefined();
    fireEvent.click(filters.getByRole('button', { name: 'הכל 2' }));
    expect(rows().getAllByRole('link')).toHaveLength(2);
  });

  it('shows a long list in parts', () => {
    const items = Array.from({ length: 60 }, (_, i) => item({ id: String(i) }));
    show({ types: ['identifier'], items });
    expect(screen.queryByRole('list', { name: 'סינון לפי סוג' })).toBeNull();
    expect(rows().getAllByRole('link')).toHaveLength(25);
    fireEvent.click(screen.getByRole('button', { name: 'הצגת עוד (נותרו 35)' }));
    fireEvent.click(screen.getByRole('button', { name: 'הצגת עוד (נותרו 10)' }));
    expect(rows().getAllByRole('link')).toHaveLength(60);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('tells an empty list, a failed read and a role that decides nothing apart', () => {
    show({ types: ['access'], items: [] });
    expect(screen.getByText('אין פריטים שממתינים לטיפול שלך.')).toBeDefined();
    cleanup();
    show(null);
    expect(screen.getByRole('alert').textContent).toContain('לא הצלחנו לטעון');
    cleanup();
    show({ types: [], items: [] });
    expect(screen.queryByRole('region')).toBeNull();
  });
});
