import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ScreenError } from '../screen-error.tsx';
import { SupplierAreaLayout } from '../supplier-area-layout.tsx';
import { SupplierAreaNotFound } from '../supplier-area-not-found.tsx';
import { DataError } from '../../data/client.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function supplier(status: number) {
  const router = createMemoryRouter(
    [
      { path: '/catalog', element: <h1>קטלוג</h1> },
      {
        path: '/supplier/:id',
        element: <main />,
        loader: () => {
          throw new DataError(status);
        },
        errorElement: <ScreenError />,
      },
    ],
    { initialEntries: ['/catalog', '/supplier/999'], initialIndex: 1 },
  );
  render(<RouterProvider router={router} />);
  return router;
}

function area() {
  const router = createMemoryRouter(
    [
      {
        path: '/supplier-area',
        Component: SupplierAreaLayout,
        children: [{ path: '*', Component: SupplierAreaNotFound }],
      },
    ],
    { initialEntries: ['/supplier-area/xyz'] },
  );
  render(<RouterProvider router={router} />);
}

function history(length: number) {
  vi.spyOn(window.history, 'length', 'get').mockReturnValue(length);
}

describe('missing supplier', () => {
  it('shows the shared not-found screen on 404 and focuses the heading', async () => {
    history(2);
    supplier(404);
    const heading = await screen.findByRole('heading', { name: 'הספק לא נמצא' });
    expect(document.activeElement).toBe(heading);
    const link = screen.getByRole('link', { name: 'חיפוש הספק בקטלוג' });
    expect(link.getAttribute('href')).toBe('/catalog');
    expect(screen.getByRole('button', { name: 'חזרה' })).toBeDefined();
    expect(screen.queryByText('לא ניתן להציג את המסך')).toBeNull();
  });

  it('keeps the generic failure screen for other statuses', async () => {
    supplier(500);
    expect(await screen.findByRole('heading', { name: 'לא ניתן להציג את המסך' })).toBeDefined();
  });

  it('hides back when there is no history and goes back otherwise', async () => {
    history(1);
    supplier(404);
    await screen.findByRole('heading', { name: 'הספק לא נמצא' });
    expect(screen.queryByRole('button', { name: 'חזרה' })).toBeNull();
    cleanup();
    history(2);
    const router = supplier(404);
    fireEvent.click(await screen.findByRole('button', { name: 'חזרה' }));
    await screen.findByRole('heading', { name: 'קטלוג' });
    expect(router.state.location.pathname).toBe('/catalog');
  });
});

describe('supplier area 404', () => {
  it('shows inside the frame without tabs or the path', async () => {
    history(2);
    area();
    const heading = await screen.findByRole('heading', { name: 'הדף לא נמצא' });
    expect(document.activeElement).toBe(heading);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByText(/xyz/)).toBeNull();
    expect(screen.getByRole('link', { name: 'לאזור האישי' }).getAttribute('href')).toBe(
      '/supplier-area',
    );
    expect(screen.getByRole('button', { name: 'חזרה' })).toBeDefined();
  });

  it('hides back when there is no history', async () => {
    history(1);
    area();
    await screen.findByRole('heading', { name: 'הדף לא נמצא' });
    expect(screen.queryByRole('button', { name: 'חזרה' })).toBeNull();
  });
});
