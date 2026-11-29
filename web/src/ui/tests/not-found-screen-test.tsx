import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import { NotFoundScreen } from '../not-found-screen.tsx';

afterEach(cleanup);

describe('NotFoundScreen', () => {
  it('shows the title, text and actions, and focuses the heading', () => {
    render(<NotFoundScreen title="כותרת" text="הסבר" actions={<a href="/x">פעולה</a>} />);
    const heading = screen.getByRole('heading', { level: 1, name: 'כותרת' });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText('הסבר')).toBeDefined();
    expect(screen.getByRole('link', { name: 'פעולה' })).toBeDefined();
  });

  it('shows the path left to right, and nothing when there is none', () => {
    const { container, rerender } = render(
      <NotFoundScreen title="t" text="x" actions={null} path="/nothing-here" />,
    );
    const bdi = container.querySelector('bdi');
    expect(bdi?.getAttribute('dir')).toBe('ltr');
    expect(bdi?.textContent).toBe('/nothing-here');
    rerender(<NotFoundScreen title="t" text="x" actions={null} />);
    expect(container.querySelector('bdi')).toBeNull();
  });

  it('draws still logo dots with one dropped, hidden from screen readers', () => {
    const { container } = render(<NotFoundScreen title="t" text="x" actions={null} />);
    const dots = container.querySelector('span[aria-hidden="true"]');
    expect(dots?.children).toHaveLength(5);
    expect(dots?.className).toContain('dropped');
  });
});
