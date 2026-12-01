import type { MouseEvent } from 'react';
import { Button, buttonClass } from '../../ui/button.tsx';
import { useCatalogSnapshot } from '../../data/react-catalog.ts';
import type { Supplier } from '../../catalog-model.ts';
import { readAnswer, type Block, type Inline, type SupplierRef } from './model/answer-blocks.ts';
import styles from './assistant.module.css';

const NO_REGISTRY = 'אין מאגר רשום';
const INACTIVE = 'לא פעיל';

/** Following an in-site link closes the chat, so the page it opens is in view. */
function closeChat(event: MouseEvent<HTMLElement>): void {
  event.currentTarget.closest('dialog')?.close();
}

function registriesOf(supplier: Supplier | undefined): string[] {
  return [...new Set((supplier?.memberships ?? []).map((m) => m.registry).filter(Boolean))];
}

function Inlines({ parts }: { parts: Inline[] }) {
  return parts.map((part, index) => {
    if (part.kind === 'strong') return <strong key={index}>{part.text}</strong>;
    if (part.kind === 'text') return part.text;
    return (
      <a key={index} href={part.href} className={styles.inline} onClick={closeChat}>
        {part.label}
      </a>
    );
  });
}

function Facts({ supplier }: { supplier: Supplier | undefined }) {
  const registries = registriesOf(supplier);
  return (
    <span className={styles.facts}>
      {supplier?.inactive ? <span className={styles.warn}>{INACTIVE}</span> : null}
      {registries.length === 0 ? <span className={styles.warn}>{NO_REGISTRY}</span> : null}
      {registries.map((name) => (
        <span key={name} className={styles.fact}>
          {name}
        </span>
      ))}
    </span>
  );
}

/** One supplier: a card with its registries and a button to its page (design 1, 1.12.2026). */
function SupplierCard({ entry, supplier }: { entry: SupplierRef; supplier: Supplier | undefined }) {
  return (
    <div className={styles.card}>
      <span className={styles.name}>{supplier?.name ?? entry.label}</span>
      <Facts supplier={supplier} />
      <a href={`#/supplier/${entry.id}`} className={buttonClass('primary')} onClick={closeChat}>
        פתיחת דף הספק
      </a>
    </div>
  );
}

/** Several suppliers: one short row each, the whole row opens the page (design 3). */
function SupplierRows({ entries, find }: { entries: SupplierRef[]; find: Finder }) {
  return (
    <ul className={styles.rows}>
      {entries.map((entry) => {
        const supplier = find(entry.id);
        return (
          <li key={entry.id}>
            <a href={`#/supplier/${entry.id}`} className={styles.row} onClick={closeChat}>
              <span className={styles.name}>{supplier?.name ?? entry.label}</span>
              <Facts supplier={supplier} />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

type Finder = (id: string) => Supplier | undefined;

function BlockView({ block, find }: { block: Block; find: Finder }) {
  if (block.kind === 'paragraph') {
    return (
      <p className={styles.para}>
        <Inlines parts={block.inlines} />
      </p>
    );
  }
  if (block.kind === 'list') {
    return (
      <ul className={styles.list}>
        {block.items.map((item, index) => (
          <li key={index}>
            <Inlines parts={item} />
          </li>
        ))}
      </ul>
    );
  }
  const [only] = block.suppliers;
  if (block.suppliers.length === 1 && only) {
    return <SupplierCard entry={only} supplier={find(only.id)} />;
  }
  return <SupplierRows entries={block.suppliers} find={find} />;
}

interface AnswerViewProps {
  text: string;
  className: string;
  /** Set on the newest answer only: its follow-up questions become buttons that ask them. */
  onFollowUp?: ((question: string) => void) | undefined;
}

/** A bot answer: text, lists, supplier cards and follow-up questions. Nothing is read as HTML. */
export function AnswerView({ text, className, onFollowUp }: AnswerViewProps) {
  const suppliers = useCatalogSnapshot()?.suppliers;
  const find: Finder = (id) => suppliers?.find((supplier) => supplier.id === id);
  const answer = readAnswer(text);
  return (
    <>
      <div className={className}>
        {answer.blocks.map((block, index) => (
          <BlockView key={index} block={block} find={find} />
        ))}
      </div>
      {onFollowUp && answer.followUps.length > 0 ? (
        <div className={styles.followUps}>
          {answer.followUps.map((question) => (
            <Button
              key={question}
              variant="plain"
              className={styles.followUp}
              onClick={() => {
                onFollowUp(question);
              }}
            >
              {question}
            </Button>
          ))}
        </div>
      ) : null}
    </>
  );
}
