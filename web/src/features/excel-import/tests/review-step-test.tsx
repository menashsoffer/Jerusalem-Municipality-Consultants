import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import * as rpc from '../../../data/rpc.ts';
import { ReviewStep } from '../components/review-step.tsx';
import type { ReviewRow } from '../model/decisions.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const row: ReviewRow = {
  rowId: 11,
  rowNumber: 2,
  raw: {},
  edited: { name: 'אבי הנדסה' },
  issues: [],
  candidates: [{ id: 's1', name: 'אבי הנדסה', match_rank: 1 }],
  choice: { decision: 'link', target: 's1' },
};

describe('import review', () => {
  it('says the comparison with existing suppliers did not load, instead of hiding it', async () => {
    vi.spyOn(rpc, 'rows').mockRejectedValue(new Error('network'));
    render(<ReviewStep rows={[row]} onRows={vi.fn()} onApprove={vi.fn()} />);
    const notice = await screen.findByRole('status');
    expect(notice.textContent).toMatch(/ההשוואה לספקים הקיימים לא נטענה/u);
  });
});
