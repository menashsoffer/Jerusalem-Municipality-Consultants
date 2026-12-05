import { useEffect, useState } from 'react';
import { useCatalogSnapshot } from '../../data/react-catalog.ts';
import type { CandidateFacts } from '../../data/identifier-decision.ts';
import type { Proposal } from './model/proposal.ts';

export type Facts = CandidateFacts | 'loading' | 'missing' | 'none';

/**
 * Reads the pending candidate of an identifier proposal as the user ('none' for other kinds);
 * the data code loads lazily, off the first screen.
 */
export function useCandidateFacts(proposal: Proposal): Facts {
  const candidate = proposal.action === 'identifier_decision' ? proposal.params.candidate : null;
  const [facts, setFacts] = useState<Facts>('loading');
  useEffect(() => {
    if (candidate === null) return;
    let live = true;
    void import('../../data/identifier-decision.ts')
      .then((data) => data.loadCandidateFacts(candidate))
      .then((found) => {
        if (live) setFacts(found ?? 'missing');
      })
      .catch(() => {
        if (live) setFacts('missing');
      });
    return () => {
      live = false;
    };
  }, [candidate]);
  return candidate === null ? 'none' : facts;
}

/** Whether the card may be approved: an identifier card only once its facts have loaded. */
export const factsReady = (facts: Facts): boolean => facts !== 'loading' && facts !== 'missing';

const SCHEMES: Record<string, string> = {
  company: 'מספר חברה',
  nonprofit: 'מספר עמותה',
  vat_dealer: 'מספר עוסק מורשה',
  personal_id: 'מספר זהות או עוסק',
};

/** The supplier name and identifier from the site's own data, never from the model's text. */
export function CandidateFactsView({ facts }: { facts: Facts }) {
  const suppliers = useCatalogSnapshot()?.suppliers;
  if (facts === 'loading' || facts === 'none') return null;
  if (facts === 'missing') {
    return <p role="status">המועמד לא נמצא: הוא אינו ממתין לאישור, או שאין הרשאה לקרוא אותו.</p>;
  }
  const name = suppliers?.find((s) => s.id.toLowerCase() === facts.supplierId.toLowerCase())?.name;
  return (
    <p>
      ספק: <span dir="auto">{name ?? 'לא ידוע'}</span>. {SCHEMES[facts.scheme] ?? facts.scheme}:{' '}
      <span dir="ltr">{facts.value}</span>
    </p>
  );
}
