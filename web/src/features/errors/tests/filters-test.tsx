// The /errors filters apply as soon as they change, with no "הצגה" button (UX review #513);
// the choice lands in the address, so the view can be reloaded or shared.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { Filters } from '../components/filters.tsx';
import { viewOf } from '../model/period.ts';

afterEach(cleanup);

function show(element: React.ReactNode, path: string) {
  const router = createMemoryRouter([{ path, element, loader: () => null }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe('errors filters', () => {
  it('apply at once: the period and the urgent box change the address', async () => {
    const view = viewOf(new URLSearchParams(''));
    const router = show(<Filters view={view} />, '/errors');
    const period = await screen.findByLabelText<HTMLSelectElement>('תקופה');
    expect(screen.queryByRole('button', { name: 'הצגה' })).toBeNull();
    const other = [...period.options].find((o) => o.value !== period.value);
    await userEvent.selectOptions(period, other?.value ?? '');
    expect(new URLSearchParams(router.state.location.search).get('days')).toBe(other?.value);
    await userEvent.click(screen.getByLabelText('רק מה שדורש טיפול'));
    expect(new URLSearchParams(router.state.location.search).get('urgent')).toBe('1');
  });
});
