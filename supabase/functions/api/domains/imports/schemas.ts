import { z } from 'zod';

// The Excel import routes. The bodies are checked only for their outer shape: the content
// rules (file, rows, decisions) answer with their own reason:<key> from the service and the
// database, as the SQL functions did, not with a generic invalid:input.

export const stageSchema = z.object({ batch: z.record(z.string(), z.unknown()) }).strict();
export const decideSchema = z.object({ decisions: z.array(z.unknown()) }).strict();
export const applySchema = z.object({ batch: z.guid() }).strict();

const candidatesSchema = z.object({
  row_id: z.number().int(),
  candidates: z.array(z.unknown()),
});

export const stagedSchema = z.object({
  batch_id: z.string().nullable(),
  duplicate: z.boolean(),
  source_document_id: z.string().optional(),
  rows: z.array(candidatesSchema).optional(),
});
/** The number of rows changed, a bare number as decide_import_rows answered. */
export const decidedSchema = z.number().int();
export const appliedSchema = z.object({
  promoted: z.number().int(),
  failed: z.number().int(),
  pending: z.number().int(),
});

export type Staged = z.infer<typeof stagedSchema>;
