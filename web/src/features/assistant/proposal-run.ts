import { supplierKey } from '../../data/react-catalog.ts';
import { israelToday } from '../../lib/dates.ts';
import type { SaveResult } from '../../data/save-change.ts';
import type { EngagementParams, Proposal, StatusProposal } from './model/proposal.ts';

async function runStatus(proposal: StatusProposal, today: string): Promise<SaveResult> {
  const { saveAndRefresh, status } = await import('../../data/save-change.ts');
  const { supplier, active, reason } = proposal.params;
  const change = active ? { active: true } : { active: false, reason, changedOn: today };
  const saved = active ? 'הספק סומן כפעיל.' : 'הספק סומן כלא פעיל.';
  return saveAndRefresh(status(supplier, change), supplierKey(supplier), saved);
}

/** Sends the create request as the user; the api and the database decide who may. */
export async function runEngagement(params: EngagementParams): Promise<SaveResult> {
  const { saveAndRefresh, createEngagement } = await import('../../data/save-change.ts');
  return saveAndRefresh(createEngagement({ ...params }), null, 'בקשת ההתקשרות נוצרה.');
}

/**
 * Sends the proposal as the user, through the same client code the site pages use. Loaded
 * on the click, so the write code stays out of the first screen.
 */
export function runProposal(proposal: Proposal, today = israelToday()): Promise<SaveResult> {
  return proposal.action === 'engagement_request'
    ? runEngagement(proposal.params)
    : runStatus(proposal, today);
}
