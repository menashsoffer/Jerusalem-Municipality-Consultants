import { z } from 'zod';

// Shapes of the procurement guide answers (issue #496). The content is read only.

export const processInputSchema = z.object({ id: z.number().int().min(1).max(1000) }).strict();
export const searchInputSchema = z.object({ query: z.string().trim().min(2).max(200) }).strict();

const verification = z.enum(['extracted', 'decided', 'unverified']);
const id = z.number().int();

const party = z.object({ id, name: z.string(), color: z.string() }).strict();

export const indexSchema = z
  .object({
    parties: z.array(party),
    processes: z.array(
      z
        .object({ id, title: z.string(), subtitle: z.string().nullable(), hidden: z.boolean() })
        .strict(),
    ),
    menu: z.array(
      z
        .object({
          id,
          menu: z.string(),
          label: z.string(),
          process_id: id.nullable(),
          target_menu: z.string().nullable(),
          url: z.string().nullable(),
        })
        .strict(),
    ),
    supplier_documents: z.array(
      z
        .object({
          requirement: z.string(),
          licensed_dealer: z.boolean(),
          exempt_dealer: z.boolean(),
          nonprofit: z.boolean(),
        })
        .strict(),
    ),
  })
  .strict();

export const processSchema = z
  .object({
    id,
    title: z.string(),
    subtitle: z.string().nullable(),
    /** The parties the process's steps name, so one call is enough to read the process. */
    parties: z.array(party),
    steps: z.array(
      z
        .object({
          id,
          row: id,
          col: id,
          kind: z.string(),
          body: z.string(),
          party_id: id.nullable(),
          popup: z.string().nullable(),
          has_amount: z.boolean(),
          verification,
        })
        .strict(),
    ),
    transitions: z.array(
      z.object({ from: id.nullable(), to: id.nullable(), verification }).strict(),
    ),
    links: z.array(
      z
        .object({
          step_id: id,
          kind: z.string(),
          url: z.string().nullable(),
          process_id: id.nullable(),
        })
        .strict(),
    ),
  })
  .strict();

export const searchSchema = z.array(
  z
    .object({ id, title: z.string(), steps: z.array(z.object({ id, body: z.string() }).strict()) })
    .strict(),
);

export type ProcessInput = z.infer<typeof processInputSchema>;
export type SearchInput = z.infer<typeof searchInputSchema>;
