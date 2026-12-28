// The added knowledge of a guide step (issue #540), drawn by its shape.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import { KnowledgeBox } from '../knowledge-box.tsx';

afterEach(cleanup);
const signers = () =>
  within(screen.getByRole('list', { name: 'חותמים' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('knowledge box', () => {
  it('shows only the signers of the picked amount', async () => {
    const tiers = [
      { label: 'עד 14,700 ש"ח', people: ['מנהל אגף'] },
      { label: 'מעל 14,700 ש"ח', people: ['מנהל אגף', 'חשב'] },
    ];
    render(<KnowledgeBox knowledge={{ kind: 'tiers', tiers }} />);
    const amounts = within(screen.getByRole('radiogroup', { name: 'סכום' }));
    expect(amounts.getByRole<HTMLInputElement>('radio', { name: 'עד 14,700 ש"ח' }).checked).toBe(
      true,
    );
    expect(signers()).toEqual(['1מנהל אגף']);
    await userEvent.click(amounts.getByRole('radio', { name: 'מעל 14,700 ש"ח' }));
    expect(signers()).toEqual(['1מנהל אגף', '2חשב']);
  });

  it('numbers signers only when the source gives an order', () => {
    render(<KnowledgeBox knowledge={{ kind: 'signers', people: ['א', 'ב'], ordered: false }} />);
    expect(screen.getByRole('heading', { name: 'מי חותם' })).toBeDefined();
    expect(signers()).toEqual(['א', 'ב']);
  });

  it('shows a list, a remark, and nothing when there is nothing', () => {
    render(<KnowledgeBox knowledge={{ kind: 'list', title: 'מסמכים', items: ['חוזה'] }} />);
    expect(screen.getByRole('heading', { name: 'מסמכים' })).toBeDefined();
    expect(screen.getByText('חוזה')).toBeDefined();
    cleanup();
    render(<KnowledgeBox knowledge={{ kind: 'list', title: '', items: ['חוזה'] }} />);
    expect(screen.queryByRole('heading')).toBeNull();
    cleanup();
    const { container } = render(<KnowledgeBox knowledge={null} />);
    expect(container.childElementCount).toBe(0);
  });
});
