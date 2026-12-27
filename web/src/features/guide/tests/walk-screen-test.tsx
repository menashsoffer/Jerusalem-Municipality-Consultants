// The walk through a guide process (issue #504): one screen per step, a pick leads to the next.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { ProcessPage } from '../process-page.tsx';
import type { GuideProcess } from '../api/guide.ts';
import { INDEX, PAYMENT, step } from './fixture.ts';

const PATH = '/guide/process/1';

function walk(search = '', process: GuideProcess = PAYMENT) {
  const data = { index: INDEX, process };
  const router = createMemoryRouter(
    [
      { id: 'process', path: '/guide/process/:id', Component: ProcessPage, loader: () => data },
      { path: '/guide', element: <h1>תפריט</h1> },
    ],
    { initialEntries: [PATH + search], hydrationData: { loaderData: { process: data } } },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const title = () => screen.getByRole('heading', { level: 1 });
const move = () => document.documentElement.dataset.guideMove;

beforeEach(() => {
  delete document.documentElement.dataset.guideMove;
});
afterEach(cleanup);

describe('guide walk', () => {
  it('opens on the first step with one way on', () => {
    walk();
    expect(title().textContent).toBe('ביצוע השרות');
    expect(screen.getByRole('link', { name: 'ממשיכים' }).getAttribute('href')).toBe(
      `${PATH}?path=1.2`,
    );
    expect(screen.getByText('השלב הבא: שלב 2')).toBeDefined();
    expect(screen.getByRole('img', { name: 'שלב 1 מתוך 4 לכל היותר' })).toBeDefined();
    expect(screen.queryByRole('list', { name: 'אפשרויות' })).toBeNull();
  });

  it('offers the options of a fork, and a pick leads to its screen', async () => {
    const router = walk('?path=1.2');
    expect(screen.getByRole('heading', { name: 'מה מתאים למקרה שלך?' })).toBeDefined();
    const options = within(screen.getByRole('list', { name: 'אפשרויות' }));
    expect(options.getAllByRole('link').length).toBe(2);
    expect(options.getByText('נבחרי ציבור')).toBeDefined();
    expect(options.getByText('לא אומת')).toBeDefined();

    await userEvent.click(options.getByRole('link', { name: /שלב 3/u }));
    expect(router.state.location.search).toBe('?path=1.2.3');
    expect(title().textContent).toBe('שלב 3');
    expect(document.activeElement).toBe(title());
    expect(move()).toBe('forward');
    expect(screen.getByText('סדר החותמים').closest('details')?.open).toBe(true);
    expect(screen.getByText('השלב הבא: סיימת')).toBeDefined();
  });

  it('goes back one screen, and from the first one to the menu', async () => {
    const router = walk('?path=1.2');
    await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));
    expect(router.state.location.search).toBe('?path=1');
    expect(move()).toBe('back');
    await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));
    expect(router.state.location.pathname).toBe('/guide');
    expect(move()).toBeUndefined();
  });

  it('goes back from the first pick to the choice of where to start (#509)', async () => {
    const transitions = [
      { from: 1, to: 3, verification: 'extracted' },
      { from: 2, to: 3, verification: 'extracted' },
    ] as const;
    const steps = [step(1, [1, 5], { popup: 'הסבר' }), step(2, [1, 2]), step(3, [3, 3])];
    const router = walk('?path=1', { ...PAYMENT, steps, transitions: [...transitions] });
    await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));
    expect(router.state.location.pathname).toBe(PATH);
    expect(title().textContent).toBe('מאיפה מתחילים?');
  });

  it('marks what was not checked, with its links and explanation', () => {
    walk('?path=1.2');
    expect(screen.getByText('סכום מ-2023, לא אומת')).toBeDefined();
    expect(screen.getByText('הסבר').closest('details')?.open).toBe(false);
    expect(screen.getByRole('link', { name: 'מסמך או טופס' }).getAttribute('href')).toBe(
      'https://sp.test/a',
    );
    cleanup();
    walk('?path=1.2.4');
    expect(screen.getByText('החיבור לא אומת')).toBeDefined();
  });

  it('ends with the picks, the next process, and a fresh start', async () => {
    const router = walk('?path=1.2.3.5');
    expect(title().textContent).toBe('סיימת');
    expect(screen.getByText('הבחירות שלך:', { exact: false }).textContent).toContain('שלב 3');
    expect(
      screen.getByRole('link', { name: 'ממשיכים בתהליך: פתיחת ספק חדש' }).getAttribute('href'),
    ).toBe('/guide/process/2');
    expect(screen.queryByText(/כאן התרשים מסתיים/u)).toBeNull();
    await userEvent.click(screen.getByRole('link', { name: 'מתחילים מההתחלה' }));
    expect(router.state.location.search).toBe('');
    expect(title().textContent).toBe('ביצוע השרות');
  });

  it('asks where to start, asks for the amount, and keeps what stands beside the chart', () => {
    const process: GuideProcess = {
      ...PAYMENT,
      steps: [
        step(1, [1, 2], { body: 'ספק רגיל' }),
        step(2, [1, 5], { body: 'ספק יחיד' }),
        step(3, [3, 2], { body: 'עד 5,000 ש"ח' }),
        step(4, [3, 4], { body: 'מעל 5,000 ש"ח' }),
        step(9, [9, 9], { body: 'נוהל רכש' }),
      ],
      transitions: [
        { from: 1, to: 3, verification: 'extracted' },
        { from: 1, to: 4, verification: 'extracted' },
        { from: 2, to: 4, verification: 'extracted' },
      ],
      links: [{ step_id: 9, kind: 'document', url: 'https://sp.test/n', process_id: null }],
    };
    walk('', process);
    expect(title().textContent).toBe('מאיפה מתחילים?');
    expect(screen.getByText('עוד מידע ומסמכים בתהליך (1)')).toBeDefined();
    expect(screen.getByText('נוהל רכש')).toBeDefined();
    cleanup();
    walk('?path=1', process);
    expect(screen.getByRole('heading', { name: 'מה הסכום?' })).toBeDefined();
    cleanup();
    walk('?path=1.3', process);
    expect(screen.getByText(/כאן התרשים מסתיים/u)).toBeDefined();
    expect(screen.getByRole('link', { name: 'לכל התהליכים' })).toBeDefined();
  });

  it('leads to the full list of steps and back', async () => {
    walk();
    await userEvent.click(screen.getByRole('link', { name: 'כל השלבים ברשימה' }));
    expect(await screen.findByRole('list', { name: 'שלבי התהליך' })).toBeDefined();
    await userEvent.click(screen.getByRole('link', { name: 'מעבר למסלול, שלב אחר שלב' }));
    expect(await screen.findByRole('link', { name: 'ממשיכים' })).toBeDefined();
    expect(title().textContent).toBe('ביצוע השרות');
  });
});
