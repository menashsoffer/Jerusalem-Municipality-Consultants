import { useRef, useState } from 'react';
import { useCatalogSnapshot } from '../../data/react-catalog.ts';
import { Button } from '../../ui/button.tsx';
import type { SaveResult } from '../../data/save-change.ts';
import type { Proposal } from './model/proposal.ts';
import { CandidateFactsView, useCandidateFacts } from './proposal-candidate.tsx';
import { runProposal } from './proposal-run.ts';
import styles from './assistant.module.css';

export { runProposal };

type Stage = 'open' | 'running' | 'done' | 'cancelled';

interface LinkProps {
  proposal: Proposal;
  name: string | undefined;
  show: boolean;
}

function CardLink({ proposal, name, show }: LinkProps) {
  if (!show) return null;
  if (proposal.action === 'engagement_request') return <a href="#/engagement">לדף הבקשות</a>;
  if (proposal.action === 'identifier_decision') return <a href="#/identifiers">למועמדי המזהה</a>;
  return <a href={`#/supplier/${proposal.params.supplier}`}>{name ?? 'לדף הספק'}</a>;
}

interface Props {
  proposal: Proposal;
  run?: (proposal: Proposal) => Promise<SaveResult>;
}

interface ActionsProps {
  running: boolean;
  blocked: boolean;
  confirm: () => void;
  cancel: () => void;
}

function Actions({ running, blocked, confirm, cancel }: ActionsProps) {
  return (
    <div className={styles.proposalActions}>
      <Button onClick={confirm} pending={running} disabled={blocked} pendingLabel="מבצע…">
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
  const id = proposal.action === 'supplier_status' ? proposal.params.supplier.toLowerCase() : '';
  const name = useCatalogSnapshot()?.suppliers.find((s) => s.id.toLowerCase() === id)?.name;
  const facts = useCandidateFacts(proposal);
  const created = stage === 'done' && !result?.error;
  const showLink = proposal.action === 'supplier_status' || created;
  return (
    <section className={styles.proposal} aria-label="פעולה מוצעת">
      <p className={styles.proposalTitle}>פעולה מוצעת</p>
      <p dir="auto">{proposal.summary}</p>
      <CandidateFactsView facts={facts} />
      <CardLink proposal={proposal} name={name} show={showLink} />
      {stage === 'open' || stage === 'running' ? (
        <Actions
          running={stage === 'running'}
          blocked={facts === 'loading' || facts === 'missing'}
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
