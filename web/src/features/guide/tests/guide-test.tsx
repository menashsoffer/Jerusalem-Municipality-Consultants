// The procurement guide pages (issue #496): menus, search, a process and its marks.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import * as apiModule from '../../../data/api.ts';
import { GuidePage } from '../guide-page.tsx';
import { loadGuideProcess } from '../api/guide.ts';
import { ProcessPage } from '../process-page.tsx';
import type { GuideProcess } from '../api/guide.ts';
import { INDEX, PAYMENT } from './fixture.ts';

function showMenu(path = '/guide') {
  const router = createMemoryRouter(
    [{ id: 'guide', path: '/guide/:menu?', Component: GuidePage, loader: () => INDEX }],
    { initialEntries: [path], hydrationData: { loaderData: { guide: INDEX } } },
  );
  render(<RouterProvider router={router} />);
}

function showProcess(process: GuideProcess) {
  const data = { index: INDEX, process };
  const router = createMemoryRouter(
    [{ id: 'process', path: '/', Component: ProcessPage, loader: () => data }],
    { hydrationData: { loaderData: { process: data } } },
  );
  render(<RouterProvider router={router} />);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('guide menus', () => {
  it('shows the home cards and the hidden sheet as its own card', () => {
    showMenu();
    expect(screen.getByRole('heading', { name: 'מה תרצה לבצע?' })).toBeDefined();
    const cards = within(screen.getByRole('list', { name: 'אפשרויות' }));
    expect(cards.getByRole('link', { name: 'תשלום לספק' }).getAttribute('href')).toBe(
      '/guide/process/1',
    );
    expect(cards.getByRole('link', { name: 'התקשרות עם שאר ספקים' }).getAttribute('href')).toBe(
      '/guide/other-suppliers',
    );
    expect(cards.getByRole('link', { name: 'רכישת טובין' })).toBeDefined();
    expect(screen.getByText(/גרסת 19.3.2023/u)).toBeDefined();
  });

  it('shows a sub menu with its external document', () => {
    showMenu('/guide/other-suppliers');
    expect(screen.getByRole('heading', { name: 'התקשרות עם שאר ספקים' })).toBeDefined();
    const link = screen.getByRole('link', { name: 'חשכ"ל (מסמך חיצוני)' });
    expect(link.getAttribute('href')).toBe('https://portal.test/doc.pdf');
    expect(screen.getByRole('link', { name: 'כל התהליכים' }).getAttribute('href')).toBe('/guide');
  });

  it('finds processes by name and says when none matches', () => {
    showMenu();
    const input = screen.getByLabelText('חיפוש תהליך לפי שם');
    fireEvent.change(input, { target: { value: 'ספק' } });
    const found = within(screen.getByRole('list', { name: 'תהליכים שנמצאו' }));
    expect(found.getByRole('link', { name: 'פתיחת ספק חדש' })).toBeDefined();
    fireEvent.change(input, { target: { value: 'אין כזה' } });
    expect(screen.getByText('לא נמצא תהליך בשם הזה.')).toBeDefined();
  });
});

describe('guide process', () => {
  it('lists the steps in reading order with who is responsible', () => {
    showProcess(PAYMENT);
    const steps = within(screen.getByRole('list', { name: 'שלבי התהליך' }));
    const items = steps.getAllByRole('listitem').filter((li) => li.id.startsWith('step-'));
    expect(items.map((li) => li.id)).toEqual(['step-1', 'step-2', 'step-3', 'step-5', 'step-4']);
    expect(screen.getByRole('heading', { name: 'מי אחראי' })).toBeDefined();
    expect(steps.getAllByText('החשבות').length).toBe(2);
    expect(steps.getByText('נבחרי ציבור')).toBeDefined();
  });

  it('marks what was not checked and shows the signing order open', () => {
    showProcess(PAYMENT);
    expect(screen.getAllByText('לא אומת').length).toBe(1);
    expect(screen.getByText('סכום מ-2023, לא אומת')).toBeDefined();
    expect(screen.getByText('(החיבור לא אומת)', { exact: false })).toBeDefined();
    const order = screen.getByText('סדר החותמים').closest('details');
    expect(order?.open).toBe(true);
    expect(screen.getByText('הסבר').closest('details')?.open).toBe(false);
  });

  it('opens web links only and links the next process', () => {
    showProcess(PAYMENT);
    expect(screen.getByRole('link', { name: 'מסמך או טופס' }).getAttribute('href')).toBe(
      'https://sp.test/a',
    );
    expect(screen.getByText('אתר חיצוני: הכתובת שמורה במקור בצורה שגויה')).toBeDefined();
    expect(
      screen.getByRole('link', { name: 'ממשיכים בתהליך: פתיחת ספק חדש' }).getAttribute('href'),
    ).toBe('/guide/process/2');
    const jump = screen.getAllByRole('link', { name: 'שלב 3' })[0];
    expect(jump?.getAttribute('href')).toBe('#step-3');
  });

  it('shows the supplier documents on the new supplier process', () => {
    showProcess({ ...PAYMENT, id: 2, title: 'פתיחת ספק חדש', subtitle: 'ספק שעוד לא במערכת' });
    expect(screen.getByRole('table', { name: 'מסמכים לפתיחת ספק' })).toBeDefined();
    expect(screen.getByText('ספק שעוד לא במערכת')).toBeDefined();
  });

  it('loads the process with the index, and refuses an id that is not a number', async () => {
    const spy = vi
      .spyOn(apiModule, 'api')
      .mockImplementation((call) => Promise.resolve(call.path === 'guide/index' ? INDEX : PAYMENT));
    expect(await loadGuideProcess({ params: { id: '1' } })).toEqual({
      index: INDEX,
      process: PAYMENT,
    });
    expect(spy).toHaveBeenCalledWith({ path: 'guide/process', body: { id: 1 } }, expect.anything());
    await expect(loadGuideProcess({ params: { id: 'x' } })).rejects.toMatchObject({ status: 404 });
  });
});
