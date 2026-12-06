import { z } from 'zod';

// The catalog snapshot: the caller's access, a version for the browser's cache, and the
// catalog rows when the caller is an active member whose cached version is out of date.

export const snapshotInput = z
  .object({ known_version: z.string().max(200).nullable().optional() })
  .strict();

const rows = z.array(z.array(z.unknown()));

const catalog = z
  .object({
    suppliers: rows,
    registries: rows,
    versions: rows,
    fields: rows,
    categories: rows,
    fieldCategories: rows,
    units: rows,
    documents: rows,
    identifiers: rows,
  })
  .strict();

const access = z
  .object({
    state: z.string().max(20),
    grants: z.array(z.object({ role: z.string().max(40), unitId: z.guid().nullable() }).strict()),
  })
  .catchall(z.boolean());

export const snapshotSchema = z
  .object({
    user_id: z.guid(),
    access,
    version: z.string().max(200),
    unchanged: z.literal(true).optional(),
    catalog: catalog.optional(),
  })
  .strict();

export type Snapshot = z.infer<typeof snapshotSchema>;
