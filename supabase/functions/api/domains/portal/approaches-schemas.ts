import { z } from 'zod';

// Shapes only. The caller check lives in the migration 20261221000000.

export const approachesRequestSchema = z.object({ supplier_id: z.guid() }).strict();

export const approachesSchema = z.array(z.looseObject({ id: z.guid() }));
