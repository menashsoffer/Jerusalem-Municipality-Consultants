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
/** The next screen is drawn in a transition, so it comes a moment after the click. */
const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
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
    expect(screen.queryByRole('list', { name: 'אפשרויות' })).toBeNull();
  });

  it('has a part of the line for every step, one more full on every screen (#540)', () => {
    const parts = () =>
      [...screen.getByRole('img').children].map((p) => p.hasAttribute('data-full'));
    walk();
    expect(screen.getByRole('img', { name: 'שלב 1 מתוך 3' })).toBeDefined();
    expect(parts()).toEqual([true, false, false]);
    expect(screen.getByText('נשארו עוד 2 שלבים')).toBeDefined();
    cleanup();
    walk('?path=1.2');
    expect(parts()).toEqual([true, true, false]);
    expect(screen.getByText('נשאר עוד שלב אחד')).toBeDefined();
    cleanup();
    walk('?path=1.2.3');
    expect(parts()).toEqual([true, true, true]);
    expect(screen.getByText('שלב אחרון')).toBeDefined();
  });

  it('offers the options of a fork, and a pick leads to its screen', async () => {
    const router = walk('?path=1.2');
    expect(screen.getByRole('heading', { name: 'מה מתאים לך?' })).toBeDefined();
    const options = within(screen.getByRole('list', { name: 'אפשרויות' }));
    expect(options.getAllByRole('link').length).toBe(2);
    expect(options.getByText('נבחרי ציבור')).toBeDefined();
    expect(options.queryByText('לא אומת')).toBeNull();

    await userEvent.click(options.getByRole('link', { name: /שלב 3/u }));
    expect(router.state.location.search).toBe('?path=1.2.3');
    expect(title().textContent).toBe('שלב 3');
    expect(document.activeElement).toBe(title());
    expect(move()).toBe('forward');
    expect(screen.getByRole('heading', { name: 'מי חותם, לפי הסדר' })).toBeDefined();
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

  it('marks what was not checked in one line, with its links and knowledge', () => {
    walk('?path=1.2');
    expect(screen.getByText('הסכומים מ-2023, לא אומתו')).toBeDefined();
    const tip = screen.getByRole('heading', { name: 'טוב לדעת' }).closest('section');
    expect(tip?.textContent).toContain('במידה ויש יתרה שלילית');
    expect(screen.getByRole('link', { name: 'לטופס' }).getAttribute('href')).toBe(
      'https://sp.test/a',
    );
    expect(screen.getByText('הקישור שמור במקור בצורה שגויה')).toBeDefined();
    cleanup();
    walk('?path=1.2.4');
    expect(screen.getByText('לא אומת')).toBeDefined();
  });

  it('ends on a finish screen with the picks, the next process, and a fresh start', async () => {
    const router = walk('?path=1.2.3');
    await userEvent.click(screen.getByRole('link', { name: 'ממשיכים' }));
    expect(router.state.location.search).toBe('?path=1.2.3.5');
    expect(await heading('סיימת!')).toBeDefined();
    expect(document.activeElement).toBe(title());
    const picks = within(screen.getByRole('list', { name: 'הבחירות שלך' }));
    expect(picks.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['שלב 3']);
    const next = screen.getByRole('link', { name: 'התהליך הבא פתיחת ספק חדש' });
    expect(next.getAttribute('href')).toBe('/guide/process/2');
    expect(screen.getByRole('link', { name: 'כל התהליכים' }).getAttribute('href')).toBe('/guide');
    await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));
    expect(await heading('שלב 3')).toBeDefined();
    await userEvent.click(screen.getByRole('link', { name: 'ממשיכים' }));
    await userEvent.click(await screen.findByRole('link', { name: 'מההתחלה' }));
    expect(router.state.location.search).toBe('');
    expect(await heading('ביצוע השרות')).toBeDefined();
  });

  it('asks to confirm the last step of a chart that simply stops, then finishes', async () => {
    const steps = [step(1, [1, 1]), step(2, [2, 1], { body: 'הבקשה נסגרת' })];
    const transitions = [{ from: 1, to: 2, verification: 'extracted' }] as const;
    const router = walk('?path=1.2', { ...PAYMENT, steps, transitions: [...transitions] });
    await userEvent.click(screen.getByRole('link', { name: 'סיימתי' }));
    expect(router.state.location.search).toBe('?path=1.2&done=1');
    // This one ended with a refusal, so there is nothing to celebrate.
    expect(await heading('המסלול נעצר כאן')).toBeDefined();
    expect(screen.getByText('הבקשה נסגרת')).toBeDefined();
    await userEvent.click(screen.getByRole('link', { name: 'חזרה' }));
    expect(router.state.location.search).toBe('?path=1.2');
  });

  it('keeps a remark beside its step, and opens a related process on the way', () => {
    const process: GuideProcess = {
      ...PAYMENT,
      steps: [step(1, [1, 1]), step(2, [2, 1]), step(3, [2, 5], { body: 'במקביל, שריון תקציב' })],
      transitions: [
        { from: 1, to: 2, verification: 'extracted' },
        { from: 1, to: 3, verification: 'extracted' },
      ],
      links: [{ step_id: 1, kind: 'process', url: null, process_id: 2 }],
    };
    walk('', process);
    expect(screen.getByRole('heading', { name: 'שימו לב' })).toBeDefined();
    expect(screen.getByText('במקביל, שריון תקציב')).toBeDefined();
    expect(screen.getByRole('link', { name: 'ממשיכים' })).toBeDefined();
    const related = within(screen.getByRole('list', { name: 'תהליכים קשורים' }));
    expect(related.getByRole('link', { name: 'פתיחת ספק חדש' })).toBeDefined();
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
    expect(screen.getByText('עוד מסמכים ומידע').textContent).toBe('עוד מסמכים ומידע1');
    expect(screen.getByText('נוהל רכש')).toBeDefined();
    cleanup();
    walk('?path=1', process);
    expect(screen.getByRole('heading', { name: 'מה הסכום?' })).toBeDefined();
    cleanup();
    walk('?path=1.3', process);
    expect(screen.getByRole('link', { name: 'סיימתי' })).toBeDefined();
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
