import { useRef, useState } from 'react';
import { supplierKey, useCatalogSnapshot } from '../../data/react-catalog.ts';
import { israelToday } from '../../lib/dates.ts';
import { Button } from '../../ui/button.tsx';
import type { SaveResult } from '../../data/save-change.ts';
import type { Proposal } from './model/proposal.ts';
import styles from './assistant.module.css';

type Stage = 'open' | 'running' | 'done' | 'cancelled';

/**
 * Sends the proposal as the user, through the same client code the supplier page uses. Loaded
 * on the click, so the write code stays out of the first screen.
 */
export async function runProposal(proposal: Proposal, today = israelToday()): Promise<SaveResult> {
  const { saveAndRefresh, status } = await import('../../data/save-change.ts');
  const { supplier, active, reason } = proposal.params;
  const change = active ? { active: true } : { active: false, reason, changedOn: today };
  const saved = active ? 'הספק סומן כפעיל.' : 'הספק סומן כלא פעיל.';
  return saveAndRefresh(status(supplier, change), supplierKey(supplier), saved);
}

interface Props {
  proposal: Proposal;
  run?: (proposal: Proposal) => Promise<SaveResult>;
}

interface ActionsProps {
  running: boolean;
  confirm: () => void;
  cancel: () => void;
}

function Actions({ running, confirm, cancel }: ActionsProps) {
  return (
    <div className={styles.proposalActions}>
      <Button onClick={confirm} pending={running} pendingLabel="מבצע…">
        אישור
      </Button>
      <Button variant="secondary" disabled={running} onClick={cancel}>
        ביטול
      </Button>
    </div>
  );
}

function Outcome({ cancelled, result }: { cancelled: boolean; result: SaveResult | null }) {
  const error = result?.error ?? '';
  const text = cancelled ? 'הפעולה בוטלה.' : error || (result?.message ?? '');
  return (
    <p role="status" className={error ? styles.proposalError : undefined}>
      {text}
    </p>
  );
}

/** A proposed action: nothing happens until "אישור", and the card sends at most once. */
export function ProposalCard({ proposal, run = runProposal }: Props) {
  const [stage, setStage] = useState<Stage>('open');
  const [result, setResult] = useState<SaveResult | null>(null);
  const sent = useRef(false);
  async function confirm(): Promise<void> {
    if (sent.current) return;
    sent.current = true;
    setStage('running');
    setResult(await run(proposal));
    setStage('done');
  }
  // The name from the site's own catalog, never from the model, so the user sees whom it touches.
  const id = proposal.params.supplier.toLowerCase();
  const name = useCatalogSnapshot()?.suppliers.find((s) => s.id.toLowerCase() === id)?.name;
  const link = `#/supplier/${proposal.params.supplier}`;
  return (
    <section className={styles.proposal} aria-label="פעולה מוצעת">
      <p className={styles.proposalTitle}>פעולה מוצעת</p>
      <p>{proposal.summary}</p>
      <a href={link}>{name ?? 'לדף הספק'}</a>
      {stage === 'open' || stage === 'running' ? (
        <Actions
          running={stage === 'running'}
          confirm={() => void confirm()}
          cancel={() => {
            setStage('cancelled');
          }}
        />
      ) : null}
      <Outcome cancelled={stage === 'cancelled'} result={result} />
    </section>
  );
}
