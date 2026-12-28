import { api } from '../../../data/api.ts';
import { invalidate } from '../../../data/screen-data.ts';
import { z } from '../../../data/zod.ts';

export const INBOX_TYPES = [
  'identifier',
  'kind',
  'category',
  'threshold',
  'link',
  'document',
  'access',
] as const;
export type InboxType = (typeof INBOX_TYPES)[number];

const inboxSchema = z.object({
  types: z.array(z.enum(INBOX_TYPES)),
  items: z.array(
    z.object({
      type: z.enum(INBOX_TYPES),
      id: z.string(),
      name: z.string().nullable(),
      what: z.string().nullable(),
      value: z.string().nullable(),
      since: z.string(),
      /** For an identifier: the registry's name and status of that number. */
      registered: z.string().nullable(),
      registrar_status: z.string().nullable(),
      /** May be decided together with others; the server checks it again. */
      bulk: z.boolean(),
    }),
  ),
});
export type Inbox = z.infer<typeof inboxSchema>;
export type InboxItem = Inbox['items'][number];

/** Everything that waits for this user's decision, the longest wait first (#517). */
export function loadInbox(): Promise<Inbox> {
  return api({ path: 'admin-queues/inbox', body: null }, inboxSchema);
}

/** The server decides up to this many in one request. */
export const BULK_MAX = 50;

const outcomeSchema = z.enum(['done', 'sent', 'already_decided', 'one_by_one', 'taken', 'failed']);
export type Outcome = z.infer<typeof outcomeSchema>;
const resultSchema = z.object({ results: z.array(z.object({ outcome: outcomeSchema })) });

/** Decides the items together, one request per type; answers what became of each. */
export async function decideTogether(items: InboxItem[], accept: boolean): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  try {
    for (const type of new Set(items.map((item) => item.type))) {
      const ids = items.filter((item) => item.type === type).map((item) => item.id);
      const body = { type, ids, accept };
      const { results } = await api({ path: 'admin-queues/inbox/decide', body }, resultSchema);
      outcomes.push(...results.map((result) => result.outcome));
    }
  } finally {
    // The identifiers screen keeps its own copy of both lists.
    await invalidate(['identifier-candidates']);
  }
  return outcomes;
}
