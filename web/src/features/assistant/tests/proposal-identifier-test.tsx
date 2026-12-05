// The identifier decision proposal: no call before the click, the database decides who may.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import * as apiModule from '../../../data/api.ts';
import * as rpcModule from '../../../data/rpc.ts';
import type * as RpcModule from '../../../data/rpc.ts';
import type * as SiteModule from '../../../data/site.ts';
import { DataError } from '../../../data/client.ts';
import { readProposals, type Proposal } from '../model/proposal.ts';
import { ProposalCard } from '../proposal-card.tsx';

const ID = 'e1000000-0000-0000-0000-000000000001';
const FACTS = [{ id: ID, supplier_id: 's1', scheme: 'company', value: '514000001' }];

vi.mock('../../../data/rpc.ts', async (original) => ({
  ...(await original<typeof RpcModule>()),
  freshToken: vi.fn(() => Promise.resolve('caller-token')),
  rows: vi.fn(() => Promise.resolve(FACTS)),
  rpc: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../../data/api.ts', () => ({ api: vi.fn(() => Promise.resolve({ id: null })) }));
vi.mock('../../../data/site.ts', async (original) => ({
  ...(await original<typeof SiteModule>()),
  loadSnapshot: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('../../../data/react-catalog.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useCatalogSnapshot: () => ({ suppliers: [{ id: 's1', name: 'אלפא בע"מ' }] }),
}));

const make = (accept: boolean): Proposal => ({
  action: 'identifier_decision',
  params: { candidate: ID, accept },
  summary: 'מועמד מזהה לפי הצעה',
});

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(apiModule.api).mockClear();
  vi.mocked(rpcModule.rows).mockClear();
});

describe('identifier decision card', () => {
  it('shows the supplier and identifier from site data and calls nothing before the click', async () => {
    render(<ProposalCard proposal={make(true)} />);
    expect(await screen.findByText('אלפא בע"מ')).toBeTruthy();
    expect(screen.getByText('514000001').getAttribute('dir')).toBe('ltr');
    expect(apiModule.api).not.toHaveBeenCalled();
  });

  it.each([
    [true, 'המועמד אושר.'],
    [false, 'המועמד נדחה.'],
  ])('sends one decision on a double click (accept %s)', async (accept, message) => {
    render(<ProposalCard proposal={make(accept)} />);
    await screen.findByText('אלפא בע"מ');
    const confirm = screen.getByRole('button', { name: 'אישור' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText(message);
    expect(apiModule.api).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiModule.api).mock.calls[0]?.[0]).toEqual({
      path: 'admin-queues/identifier-candidates/decide',
      body: { candidate: ID, accept },
    });
  });

  it('shows the refusal for a role without permission', async () => {
    const refused = new DataError(403);
    vi.mocked(apiModule.api).mockRejectedValueOnce(refused);
    render(<ProposalCard proposal={make(true)} />);
    await screen.findByText('אלפא בע"מ');
    fireEvent.click(screen.getByRole('button', { name: 'אישור' }));
    const status = await screen.findByText(refused.message);
    expect(status.getAttribute('role')).toBe('status');
    expect(screen.queryByText('המועמד אושר.')).toBeNull();
  });

  it('keeps approval disabled until the supplier and identifier have loaded', async () => {
    let release: (value: typeof FACTS) => void = () => undefined;
    vi.mocked(rpcModule.rows).mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    render(<ProposalCard proposal={make(true)} />);
    const confirm = screen.getByRole('button', { name: 'אישור' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(confirm);
    expect(apiModule.api).not.toHaveBeenCalled();
    release(FACTS);
    await screen.findByText('אלפא בע"מ');
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
  });

  it('disables approval when the candidate is not found', async () => {
    vi.mocked(rpcModule.rows).mockResolvedValueOnce([]);
    render(<ProposalCard proposal={make(true)} />);
    await screen.findByText(/המועמד לא נמצא/u);
    const confirm = screen.getByRole('button', { name: 'אישור' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('reading identifier proposals', () => {
  it('keeps a well-formed one and drops malformed ones', () => {
    const good = make(false);
    const bad = [
      { ...good, params: { candidate: 'x', accept: true } },
      { ...good, params: { candidate: ID, accept: 'yes' } },
      { ...good, params: null },
    ];
    expect(readProposals([good, ...bad])).toEqual([good]);
  });
});
