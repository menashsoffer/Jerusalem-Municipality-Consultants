// The amount typed in the catalog bar prefills the details form (catalog guided search 3.7).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { EngagementPage } from '../engagement-page.tsx';
import type { loader } from '../engagement-page.tsx';
type PageData = Awaited<ReturnType<typeof loader>>;

const KEY = 'consultants-shortlist-amount-v1';
const supplier = {
  id: '10000000-0000-4000-8000-000000000001',
  name: 'ספק א',
  inactive: false,
  emails: [],
  phones: [],
  lastApproached: null,
};

async function openDetails() {
  const value: PageData = {
    suppliers: [supplier],
    units: [{ id: 'u1', name: 'אגף 1' }],
    today: '2026-11-17',
    saved: null,
  };
  const router = createMemoryRouter(
    [{ id: 'engagement', path: '/', Component: EngagementPage, loader: () => value }],
    { hydrationData: { loaderData: { engagement: value } } },
  );
  render(<RouterProvider router={router} />);
  await userEvent.click(screen.getByRole('button', { name: 'המשך' }));
  await vi.waitFor(() => {
    expect(document.activeElement?.textContent).toBe('פרטי הבקשה');
  });
  return screen.getByLabelText<HTMLInputElement>(/^אומדן בש״ח/u);
}

beforeEach(() => {
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
});

describe('estimated value prefill', () => {
  it('holds the stored amount and stays editable', async () => {
    sessionStorage.setItem(KEY, '250000');
    const field = await openDetails();
    expect(field.value).toBe('250000');
    await userEvent.clear(field);
    await userEvent.type(field, '300');
    expect(field.value).toBe('300');
  });

  it('is empty without a stored amount', async () => {
    expect((await openDetails()).value).toBe('');
  });

  it.each(['"text"', '-5', '1.5', '{broken'])('ignores the stored value %s', async (raw) => {
    sessionStorage.setItem(KEY, raw);
    expect((await openDetails()).value).toBe('');
  });
});
