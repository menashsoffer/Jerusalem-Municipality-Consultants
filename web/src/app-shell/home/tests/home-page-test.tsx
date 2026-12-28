import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Access } from '../../../data/access.ts';
import * as data from '../../../data/api.ts';
import * as rpc from '../../../data/rpc.ts';
import { HomePage, loader } from '../home-page.tsx';
import { setHomeView } from '../model/home-view.ts';
import type { HomeOverview } from '../model/overview.ts';

const ACCESS: Access = {
  state: 'active',
  member: true,
  admin: true,
  editor: false,
  manager: false,
  grants: [],
};
const HOME: HomeOverview = {
  active_suppliers: 1276,
  registries: 49,
  memberships: 2798,
  memberships_verified: 28,
  suppliers_identified: 473,
  my_open_requests: 2,
  lapsed: [{ registry_id: 'r1', name: 'פיתוח המשאב האנושי', count: 66, ended_on: '2026-11-07' }],
  kind_suggestions_pending: 297,
  registries_without_unit: 23,
};

function signIn(access: Access, home: HomeOverview | Error) {
  vi.spyOn(rpc, 'getAdminSession').mockReturnValue({ token: 't', exp: 1, refresh: 'r' });
  vi.spyOn(rpc, 'identity').mockResolvedValue({ userId: 'u', access });
  vi.spyOn(data, 'api').mockImplementation(({ path }) => {
    if (path === 'overview/home')
      return home instanceof Error ? Promise.reject(home) : Promise.resolve(home);
    return Promise.resolve({ identifiers_pending: 377 });
  });
}

function open() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <HomePage />, loader },
      { path: '/catalog', element: <h1>איתור ספקים</h1> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// An administrator starts at the chat home; these tests cover the pages home they can choose.
beforeEach(() => {
  setHomeView('pages');
});

describe('home screen', () => {
  it('starts an administrator at the chat, one click from the pages home and back', async () => {
    setHomeView('chat');
    signIn(ACCESS, HOME);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'תצוגת עמודים' }));
    expect(await screen.findByRole('searchbox', { name: 'חיפוש ספק' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: "תצוגת צ'אט" }));
    expect(await screen.findByLabelText('השאלה שלך')).toBeDefined();
  });

  it('keeps the pages home for staff without מנש, whatever is remembered', async () => {
    setHomeView('chat');
    signIn({ ...ACCESS, admin: false, editor: true }, HOME);
    open();
    expect(await screen.findByRole('searchbox', { name: 'חיפוש ספק' })).toBeDefined();
    expect(screen.queryByRole('button', { name: "תצוגת צ'אט" })).toBeNull();
  });

  it('shows what waits, the quick actions and the registry numbers', async () => {
    signIn(ACCESS, HOME);
    open();
    expect(await screen.findByRole('heading', { level: 1, name: /טוב/ })).toBeDefined();
    expect(screen.getByText('יש 4 נושאים פתוחים, אחד מהם דחוף.')).toBeDefined();
    expect(screen.getByRole('region', { name: /^דחוף/ }).textContent).toContain('פיתוח המשאב');
    expect(screen.getByRole('region', { name: /^מחכה לאישור שלך/ }).textContent).toContain('297');
    expect(screen.getByRole('region', { name: /^להשלים/ }).textContent).toContain('23');
    const waiting = screen.getByRole('region', { name: 'מחכה לך' });
    expect(waiting.textContent).toContain('66 ספקים במאגר "פיתוח המשאב האנושי"');
    expect(waiting.textContent).toContain('377 מועמדים ממתינים');
    expect(screen.getByRole('link', { name: 'קליטת ספקים מאקסל' })).toBeDefined();
    expect(screen.getByRole('region', { name: 'מצב המאגרים' }).textContent).toContain('1,276');
  });

  it('links each number to the screen that changes it, for whoever may open it', async () => {
    const linked = () =>
      ['ספקים פעילים', 'שיוכים שנבדקו', 'ספקים עם מזהה מאושר', 'בקשות התקשרות פתוחות'].map(
        (name) => screen.queryByRole('link', { name })?.getAttribute('href') ?? null,
      );
    signIn(ACCESS, HOME);
    open();
    await screen.findByText('ספקים פעילים');
    expect(linked()).toEqual(['/catalog', '/registries', '/identifiers', '/engagement']);
    cleanup();
    signIn({ ...ACCESS, admin: false }, HOME);
    open();
    await screen.findByText('ספקים פעילים');
    expect(linked()).toEqual(['/catalog', null, null, '/engagement']);
  });

  it('leads every member of staff to the procurement guide', async () => {
    signIn({ ...ACCESS, admin: false }, HOME);
    open();
    const guide = await screen.findByRole('link', { name: 'לומדת התהליכים' });
    expect(guide.getAttribute('href')).toBe('/guide');
  });

  it('opens the catalog with the search typed on the home screen', async () => {
    signIn(ACCESS, HOME);
    const router = open();
    const box = await screen.findByRole('searchbox', { name: 'חיפוש ספק' });
    fireEvent.change(box, { target: { value: 'הדרכה' } });
    fireEvent.click(screen.getByRole('button', { name: 'חיפוש' }));
    await screen.findByRole('heading', { name: 'איתור ספקים' });
    expect(router.state.location.state).toEqual({ query: 'הדרכה' });
    expect(data.api).toHaveBeenCalledWith(
      { path: 'overview/search', body: { query: 'הדרכה' } },
      expect.anything(),
    );
  });

  it('offers the searches staff made most, each opening the catalog with that search', async () => {
    signIn(ACCESS, { ...HOME, popular_searches: [{ term: 'הנדסה', count: 7 }] });
    const router = open();
    expect(await screen.findByText('חיפושים נפוצים:')).toBeDefined();
    fireEvent.click(screen.getByRole('link', { name: 'הנדסה' }));
    await screen.findByRole('heading', { name: 'איתור ספקים' });
    expect(router.state.location.state).toEqual({ query: 'הנדסה' });
  });

  it('opens a lapsed registry from its lane, already filtered', async () => {
    signIn(ACCESS, HOME);
    const router = open();
    fireEvent.click(await screen.findByRole('button', { name: /^לרשימה: 66 ספקים/ }));
    await screen.findByRole('heading', { name: 'איתור ספקים' });
    expect(router.state.location.state).toEqual({ registry: 'r1', validity: 'expired' });
  });

  it('still works when the numbers cannot be read, and hides admin actions', async () => {
    signIn({ ...ACCESS, admin: false, grants: [{ role: 'viewer', unitId: 'x' }] }, new Error('x'));
    open();
    expect(await screen.findByText('מצב המאגרים לא נטען.')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'קליטת ספקים מאקסל' })).toBeNull();
    expect(screen.getByText('אין כרגע עבודה שמחכה לך.')).toBeDefined();
    expect(screen.getByText('הכול טופל. יום שקט לפניך.')).toBeDefined();
  });

  it('sends someone who is not active staff to the catalog', async () => {
    signIn({ ...ACCESS, state: 'pending', member: false, admin: false }, HOME);
    const router = open();
    await screen.findByRole('heading', { name: 'איתור ספקים' });
    expect(router.state.location.pathname).toBe('/catalog');
  });
});
