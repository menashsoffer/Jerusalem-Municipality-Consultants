// A proposed action runs only on the user's click, at most once, through the site API.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import * as api from '../../../data/api.ts';
import type * as ApiModule from '../../../data/api.ts';
import type * as RpcModule from '../../../data/rpc.ts';
import type * as SiteModule from '../../../data/site.ts';
import { DataError } from '../../../data/client.ts';
import { readProposals, type Proposal } from '../model/proposal.ts';
import { ProposalCard, runProposal } from '../proposal-card.tsx';

vi.mock('../../../data/api.ts', async (original) => ({
  ...(await original<typeof ApiModule>()),
  api: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../../data/rpc.ts', async (original) => ({
  ...(await original<typeof RpcModule>()),
  freshToken: vi.fn(() => Promise.resolve('caller-token')),
}));
vi.mock('../../../data/site.ts', async (original) => ({
  ...(await original<typeof SiteModule>()),
  loadSnapshot: vi.fn(() => Promise.resolve(null)),
}));

const ID = 'd6000000-0000-0000-0000-000000000001';
const OFF: Proposal = {
  action: 'supplier_status',
  params: { supplier: ID, active: false, reason: 'החברה פורקה' },
  summary: 'סימון הספק כלא פעיל. סיבה: החברה פורקה',
};

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(api.api).mockClear();
});

describe('proposal card', () => {
  it('sends nothing until the user confirms', () => {
    render(<ProposalCard proposal={OFF} />);
    expect(screen.getByText(OFF.summary)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'לדף הספק' }).getAttribute('href')).toBe(
      `#/supplier/${ID}`,
    );
    expect(api.api).not.toHaveBeenCalled();
  });

  it('sends one request for a double click and shows the result', async () => {
    render(<ProposalCard proposal={OFF} />);
    const confirm = screen.getByRole('button', { name: 'אישור' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText('הספק סומן כלא פעיל.');
    expect(api.api).toHaveBeenCalledTimes(1);
    const [call] = vi.mocked(api.api).mock.calls[0] ?? [];
    expect(call?.path).toBe('suppliers/status');
    expect(call?.body).toMatchObject({ supplier: ID, active: false, reason: 'החברה פורקה' });
    expect(screen.queryByRole('button', { name: 'אישור' })).toBeNull();
  });

  it('shows the refusal of a role without permission', async () => {
    const refused = new DataError(403);
    vi.mocked(api.api).mockRejectedValueOnce(refused);
    render(<ProposalCard proposal={OFF} />);
    fireEvent.click(screen.getByRole('button', { name: 'אישור' }));
    await screen.findByText(refused.message);
    expect(api.api).toHaveBeenCalledTimes(1);
  });

  it('closes on cancel without any request', () => {
    render(<ProposalCard proposal={OFF} />);
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(screen.getByText('הפעולה בוטלה.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'אישור' })).toBeNull();
    expect(api.api).not.toHaveBeenCalled();
  });

  it('deactivates with the reason and today, and reactivates with nothing else', async () => {
    await runProposal(OFF, '2026-12-01');
    const on = { ...OFF, params: { ...OFF.params, active: true } };
    await runProposal(on, '2026-12-01');
    const bodies = vi.mocked(api.api).mock.calls.map(([call]) => call.body);
    expect(bodies).toEqual([
      { supplier: ID, active: false, reason: 'החברה פורקה', changedOn: '2026-12-01' },
      { supplier: ID, active: true },
    ]);
  });
});

describe('reading proposals', () => {
  it('keeps well-formed proposals and drops the rest', () => {
    const bad = [
      { ...OFF, action: 'delete_supplier' },
      { ...OFF, params: { ...OFF.params, supplier: 'x' } },
      { ...OFF, params: { ...OFF.params, reason: ' ' } },
      'x',
    ];
    expect(readProposals([OFF, ...bad])).toEqual([OFF]);
    expect(readProposals(null)).toEqual([]);
  });
});
