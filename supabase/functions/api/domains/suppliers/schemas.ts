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

/** The supplier page's rows that the catalog does not carry (old supplier_detail). */
export const detailSchema = z.object({ supplier: id }).strict();
const stamp = z.string().nullable();
export const detailResultSchema = z
  .object({
    identifiers: z.array(
      z
        .object({
          id,
          scheme: z.string(),
          value: z.string(),
          review_status: z.string(),
          source: z.string(),
          registrar_status: z.string().nullable(),
          registry_details: z.unknown(),
          checked_at: stamp,
        })
        .strict(),
    ),
    contacts: z.array(
      z
        .object({
          id,
          kind: z.string(),
          value: z.string(),
          is_valid: z.boolean().nullable(),
          source_document_id: id.nullable(),
          status: z.string(),
          map: z.object({ result: z.string(), label: z.string().nullable() }).strict().nullable(),
        })
        .strict(),
    ),
    audit: z
      .array(
        z
          .object({
            id: z.number(),
            table_name: z.string(),
            row_id: z.string(),
            operation: z.string(),
            changes: z.unknown(),
            created_at: z.string(),
          })
          .strict(),
      )
      .nullable(),
  })
  .strict();

/** A pool membership, for a chosen or a new supplier (old save_supplier_membership). */
const optionalId = z.union([id, z.literal('')]).optional();
const optionalDay = z.union([day, z.literal('')]).optional();
const short = z.string().max(40).optional();
const long = z.string().max(500).optional();
export const membershipSchema = z
  .object({
    supplier_id: optionalId,
    display_name: long,
    entity_kind: short,
    registry_version_id: optionalId,
    registry_field_id: optionalId,
    registered_from: optionalDay,
    registered_until: optionalDay,
    engagement_started_on: optionalDay,
    identifier: short,
    identifier_scheme: short,
    phone: long,
    email: long,
  })
  .strict();
export const savedMembershipSchema = z.object({ supplier: id }).strict();

export type StatusChange = z.infer<typeof statusSchema>;
export type ChangeCancellation = z.infer<typeof cancelChangeSchema>;
export type SupplierChange = z.infer<typeof changeSchema>['change'];
export type ChangeDecision = z.infer<typeof decisionSchema>;
export type CheckResult = z.infer<typeof checkResultSchema>;
export type Submitted = z.infer<typeof submittedSchema>;
export type SupplierDetail = z.infer<typeof detailResultSchema>;
export type Membership = z.infer<typeof membershipSchema>;
