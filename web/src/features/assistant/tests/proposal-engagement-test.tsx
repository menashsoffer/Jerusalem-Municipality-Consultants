// The engagement request proposal: nothing is sent before the click, and the api decides who may.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import * as api from '../../../data/api.ts';
import type * as ApiModule from '../../../data/api.ts';
import type * as RpcModule from '../../../data/rpc.ts';
import type * as SiteModule from '../../../data/site.ts';
import { DataError } from '../../../data/client.ts';
import { readProposals, type Proposal } from '../model/proposal.ts';
import { ProposalCard } from '../proposal-card.tsx';
import { runEngagement } from '../proposal-run.ts';

vi.mock('../../../data/api.ts', async (original) => ({
  ...(await original<typeof ApiModule>()),
  api: vi.fn(() => Promise.resolve({ id: 'new-request' })),
}));
vi.mock('../../../data/rpc.ts', async (original) => ({
  ...(await original<typeof RpcModule>()),
  freshToken: vi.fn(() => Promise.resolve('caller-token')),
}));
vi.mock('../../../data/site.ts', async (original) => ({
  ...(await original<typeof SiteModule>()),
  loadSnapshot: vi.fn(() => Promise.resolve(null)),
}));

const PARAMS = {
  unitId: 'd6000000-0000-0000-0000-000000000001',
  subject: 'ייעוץ משפטי',
  estimatedValue: 120000,
  valueIncludesVat: true,
  requestedExemption: null,
};
const ENGAGEMENT: Proposal = {
  action: 'engagement_request',
  params: PARAMS,
  summary: 'יצירת בקשת התקשרות: ייעוץ משפטי.',
};

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(api.api).mockClear();
});

describe('engagement proposal card', () => {
  it('sends nothing until the user confirms', () => {
    render(<ProposalCard proposal={ENGAGEMENT} />);
    expect(screen.getByText(ENGAGEMENT.summary)).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(api.api).not.toHaveBeenCalled();
  });

  it('sends one create request on a double click and links to the requests', async () => {
    render(<ProposalCard proposal={ENGAGEMENT} />);
    const confirm = screen.getByRole('button', { name: 'אישור' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText('בקשת ההתקשרות נוצרה.');
    expect(api.api).toHaveBeenCalledTimes(1);
    const [call] = vi.mocked(api.api).mock.calls[0] ?? [];
    expect(call?.path).toBe('engagements/create');
    expect(call?.body).toEqual(PARAMS);
    expect(screen.getByRole('link', { name: 'לדף הבקשות' }).getAttribute('href')).toBe(
      '#/engagement',
    );
  });

  it('shows the refusal for a viewer and no success or link', async () => {
    const refused = new DataError(403);
    vi.mocked(api.api).mockRejectedValueOnce(refused);
    render(<ProposalCard proposal={ENGAGEMENT} />);
    fireEvent.click(screen.getByRole('button', { name: 'אישור' }));
    const status = await screen.findByText(refused.message);
    expect(status.getAttribute('role')).toBe('status');
    expect(screen.queryByText('בקשת ההתקשרות נוצרה.')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('runEngagement', () => {
  it('posts the proposal fields to engagements/create', async () => {
    const result = await runEngagement(PARAMS);
    expect(result.error).toBe('');
    expect(vi.mocked(api.api).mock.calls.map(([call]) => call.body)).toEqual([PARAMS]);
  });
});

describe('reading engagement proposals', () => {
  it('keeps a well-formed one and drops malformed ones', () => {
    const bad = [
      { ...ENGAGEMENT, params: { ...PARAMS, unitId: 'x' } },
      { ...ENGAGEMENT, params: { ...PARAMS, estimatedValue: '5' } },
      { ...ENGAGEMENT, params: { ...PARAMS, subject: 'א'.repeat(1001) } },
      { ...ENGAGEMENT, params: { ...PARAMS, valueIncludesVat: 'yes' } },
      { ...ENGAGEMENT, action: 'delete_request' },
    ];
    expect(readProposals([ENGAGEMENT, ...bad])).toEqual([ENGAGEMENT]);
  });

  it('keeps one whose subject is as long as the api allows', () => {
    const subject = 'א'.repeat(1000);
    const summary = `יצירת בקשת התקשרות: ${subject}. שווי משוער 999,999,999,999 ש"ח, לא כולל מע"מ.`;
    const long = { ...ENGAGEMENT, params: { ...PARAMS, subject }, summary };
    expect(readProposals([long])).toEqual([long]);
  });
});
