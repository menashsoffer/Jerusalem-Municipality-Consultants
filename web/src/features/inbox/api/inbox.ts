import { api } from '../../../data/api.ts';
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
      source: z.string().nullable(),
      since: z.string(),
    }),
  ),
});
export type Inbox = z.infer<typeof inboxSchema>;
export type InboxItem = Inbox['items'][number];

/** Everything that waits for this user's decision, the longest wait first (#517). */
export function loadInbox(): Promise<Inbox> {
  return api({ path: 'admin-queues/inbox', body: null }, inboxSchema);
}
