import { z } from 'zod';

// The unified inbox (#517): one row per item that waits for a decision. Codes only; the site
// words them. `types` lists what the caller may handle, so "nothing waits" and "not yours"
// read differently.

export const INBOX_TYPES = [
  'identifier',
  'kind',
  'category',
  'threshold',
  'link',
  'document',
  'access',
] as const;

export const inboxSchema = z
  .object({
    types: z.array(z.enum(INBOX_TYPES)),
    items: z.array(
      z
        .object({
          type: z.enum(INBOX_TYPES),
          id: z.guid(),
          /** The supplier, person, category or month the item is about. */
          name: z.string().nullable(),
          /** What is proposed, as a code of its type, and the value that goes with it. */
          what: z.string().nullable(),
          value: z.string().nullable(),
          source: z.string().nullable(),
          since: z.string(),
          /** For an identifier: the registry's name and status of that number. */
          registered: z.string().nullable(),
          registrar_status: z.string().nullable(),
          /** May be decided together with others; the decision checks it again. */
          bulk: z.boolean(),
        })
        .strict(),
    ),
  })
  .strict();

export type InboxType = (typeof INBOX_TYPES)[number];
export type Inbox = z.infer<typeof inboxSchema>;
