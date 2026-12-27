// The /usage filters apply as soon as they change, with no "הצגה" button (UX review #513);
// the choice lands in the address, so the view can be reloaded or shared.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { Filters } from '../components/filters.tsx';
import { rangeOf } from '../model/range.ts';

afterEach(cleanup);

function show(element: React.ReactNode, path: string) {
  const router = createMemoryRouter([{ path, element, loader: () => null }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe('usage filters', () => {
  it('apply at once: the role changes the address and keeps the period', async () => {
    const range = rangeOf(new URLSearchParams('days=30'), '2026-11-22');
    const router = show(<Filters range={range} />, '/usage');
    const role = await screen.findByLabelText('תפקיד');
    expect(screen.queryByRole('button', { name: 'הצגה' })).toBeNull();
    await userEvent.selectOptions(role, 'supplier');
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get('role')).toBe('supplier');
    expect(params.get('days')).toBe('30');
  });
});
