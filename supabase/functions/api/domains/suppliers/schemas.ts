import { z } from 'zod';

// Shapes only. The text rules for a reason and a source stay in the suppliers trigger
// (check_rules), so the site gets the same `invalid:<key>` answers as before.

const id = z.guid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const statusSchema = z
  .object({
    supplier: id,
    active: z.boolean(),
    reason: z.string().max(4000).optional(),
    source: z.string().max(4000).optional(),
    changedOn: day.optional(),
  })
  .strict();
export const cancelChangeSchema = z.object({ request: id }).strict();

/** A change to a supplier's name, kind or a contact, in the site's shape. Rules stay in SQL. */
export const changeSchema = z
  .object({
    change: z
      .object({
        supplier_id: id,
        kind: z.enum(['rename', 'entity_kind', 'contact']),
        value: z.string().max(4000),
        contact_kind: z.string().max(40).optional(),
        contact_id: z.union([id, z.literal('')]).optional(),
        reason: z.string().max(4000).optional(),
      })
      .strict(),
  })
  .strict();
export const decisionSchema = z
  .object({ request: id, approve: z.boolean(), note: z.string().max(4000).nullable() })
  .strict();

const checkSchema = z.looseObject({ check: z.string(), outcome: z.string() });
export const checkResultSchema = z
  .object({ outcome: z.enum(['green', 'yellow', 'red']), checks: z.array(checkSchema) })
  .strict();
export const submittedSchema = z
  .object({
    request_id: id,
    status: z.enum(['pending', 'applied', 'approved']),
    outcome: z.enum(['green', 'yellow']),
    checks: z.array(checkSchema),
  })
  .strict();

export type StatusChange = z.infer<typeof statusSchema>;
export type ChangeCancellation = z.infer<typeof cancelChangeSchema>;
export type SupplierChange = z.infer<typeof changeSchema>['change'];
export type ChangeDecision = z.infer<typeof decisionSchema>;
export type CheckResult = z.infer<typeof checkResultSchema>;
export type Submitted = z.infer<typeof submittedSchema>;
