// The procurement guide ("חשבות בקליק", issue #496), read from GET /api/guide/index and
// POST /api/guide/process. Every member reads it; nobody writes it from the site.
import type { LoaderFunctionArgs } from 'react-router';
import { api } from '../../../data/api.ts';
import { DataError } from '../../../data/client.ts';
import { z } from '../../../data/zod.ts';

const id = z.number().int();
const verification = z.enum(['extracted', 'decided', 'unverified']);

const party = z.object({ id, name: z.string(), color: z.string() });

const indexSchema = z.object({
  parties: z.array(party),
  processes: z.array(
    z.object({ id, title: z.string(), subtitle: z.string().nullable(), hidden: z.boolean() }),
  ),
  menu: z.array(
    z.object({
      id,
      menu: z.string(),
      label: z.string(),
      process_id: id.nullable(),
      target_menu: z.string().nullable(),
      url: z.string().nullable(),
    }),
  ),
  supplier_documents: z.array(
    z.object({
      requirement: z.string(),
      licensed_dealer: z.boolean(),
      exempt_dealer: z.boolean(),
      nonprofit: z.boolean(),
    }),
  ),
});

const processSchema = z.object({
  id,
  title: z.string(),
  subtitle: z.string().nullable(),
  parties: z.array(party),
  steps: z.array(
    z.object({
      id,
      row: id,
      col: id,
      kind: z.string(),
      body: z.string(),
      party_id: id.nullable(),
      popup: z.string().nullable(),
      has_amount: z.boolean(),
      verification,
    }),
  ),
  transitions: z.array(z.object({ from: id.nullable(), to: id.nullable(), verification })),
  links: z.array(
    z.object({
      step_id: id,
      kind: z.string(),
      url: z.string().nullable(),
      process_id: id.nullable(),
    }),
  ),
});

export type GuideIndex = z.infer<typeof indexSchema>;
export type GuideProcess = z.infer<typeof processSchema>;
export type GuideStep = GuideProcess['steps'][number];
export type GuideLink = GuideProcess['links'][number];

export function loadGuideIndex(): Promise<GuideIndex> {
  return api({ path: 'guide/index', body: null }, indexSchema);
}

/** The process of the route's :id with the index (names of other processes and parties). */
export async function loadGuideProcess({ params }: Pick<LoaderFunctionArgs, 'params'>) {
  const processId = Number(params.id);
  if (!Number.isInteger(processId) || processId < 1) throw new DataError(404);
  const [index, process] = await Promise.all([
    loadGuideIndex(),
    api({ path: 'guide/process', body: { id: processId } }, processSchema),
  ]);
  return { index, process };
}
