import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';
import type { AnswerRequest } from './approaches-schemas.ts';

// The approaches of a supplier, as the caller. A helper that checks the caller is linked to
// the supplier; approach_responses itself stays closed (sealed offers). The answer is a plain
// insert and the withdrawal a plain update: the stage_response_write and stage_response_update
// triggers and the row policies decide.

export async function approaches(db: Db, supplier: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_approaches_read(${supplier}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

export type NewAnswer = Omit<AnswerRequest, 'offer_amount'> & { offer_amount: string | null };

export async function insertResponse(db: Db, answer: NewAnswer): Promise<string | undefined> {
  const result = await sql<{ id: string }>`
    insert into public.approach_responses (approach_id, answer, offer_amount,
      offer_includes_vat, decline_reason, note, file_path)
    values (${answer.approach_id}::uuid, ${answer.answer}, ${answer.offer_amount}::numeric,
      ${answer.offer_includes_vat ?? null}::boolean, ${answer.decline_reason ?? null},
      ${answer.note ?? null}, ${answer.file_path ?? null})
    returning id`.execute(db);
  return result.rows[0]?.id;
}

export async function readResponse(db: Db, response: string): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.portal_response_read(${response}::uuid) as v`.execute(db);
  return result.rows[0]?.v;
}

/** Rows touched: 0 when the answer is not the caller's supplier's, 1 once withdrawn. */
export async function withdrawResponse(db: Db, response: string): Promise<number> {
  const result = await sql`
    update public.approach_responses set withdrawn_at = now()
    where id = ${response}::uuid returning id`.execute(db);
  return result.rows.length;
}
