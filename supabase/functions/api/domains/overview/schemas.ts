import { z } from 'zod';

// The home screen's counts and the search log. Counts are numbers only: no row leaves here.

const count = z.number().int().nonnegative();

export const homeSchema = z
  .object({
    active_suppliers: count,
    registries: count,
    memberships: count,
    memberships_verified: count,
    suppliers_identified: count,
    my_open_requests: count,
    requests_to_award: count,
    lapsed: z.array(
      z.object({ registry_id: z.guid(), name: z.string(), count, ended_on: z.string() }).strict(),
    ),
    popular_searches: z.array(z.object({ term: z.string(), count }).strict()),
    kind_suggestions_pending: count.optional(),
    registries_without_unit: count.optional(),
  })
  .strict();

export const adminSchema = z
  .object({
    users_pending: count.optional(),
    identifiers_pending: count.optional(),
    categories_pending: count.optional(),
    thresholds_pending: count.optional(),
    addresses_not_found: count.optional(),
    supplier_links_pending: count.optional(),
  })
  .strict();

export const searchSchema = z.object({ query: z.string().max(200) }).strict();

export type Home = z.infer<typeof homeSchema>;
export type AdminCounts = z.infer<typeof adminSchema>;
