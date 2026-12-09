import { z } from 'zod';

// Shapes only. The rules (checks, quota, duplicates, kinds, dates, files) live in the migration,
// so the site gets the same `reason:<key>` answers as from the old SQL functions.

// supplier_id is checked in the service: a malformed one answers reason:supplier_unavailable.
export const supplierBodySchema = z.object({ supplier_id: z.string().max(100) }).strict();

export const proposeSchema = z
  .object({
    supplier_id: z.guid(),
    kind: z.enum(['rename', 'entity_kind', 'contact']),
    value: z.string(),
    contact_kind: z.string().max(40).nullish(),
    contact_id: z.union([z.guid(), z.literal('')]).nullish(),
    reason: z.string().max(2000).nullish(),
  })
  .strict();

// valid_until is checked in the service: a bad date answers reason:date_invalid.
export const saveDocumentSchema = z
  .object({
    supplier_id: z.string().max(100),
    kind: z.string().max(40),
    storage_path: z.string().max(500).nullish(),
    valid_until: z.unknown(),
  })
  .strict();

export const supplierSchema = z.looseObject({
  id: z.guid(),
  contacts: z.array(z.looseObject({ id: z.guid() })),
});
export const changesSchema = z.array(z.looseObject({ id: z.guid() }));
export const proposedSchema = z
  .object({ request_id: z.guid(), status: z.literal('pending') })
  .strict();
export const documentsSchema = z.looseObject({
  kinds: z.array(z.string()),
  documents: z.array(z.looseObject({ id: z.guid() })),
});
export const documentSchema = z.looseObject({ id: z.guid() });

export const cancelChangeSchema = z.object({ request_id: z.guid() }).strict();

export type SupplierBody = z.infer<typeof supplierBodySchema>;
export type Propose = z.infer<typeof proposeSchema>;
export type SaveDocument = z.infer<typeof saveDocumentSchema>;
