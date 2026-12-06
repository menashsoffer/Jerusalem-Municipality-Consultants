import type { Db } from '../../server/db.ts';
import { buildCatalog, type CatalogRows } from './build.ts';
import * as q from './queries.ts';

// The catalog snapshot (moved from catalog_snapshot): every signed-in person gets their
// access and a version; only an active member whose cached copy is out of date gets the rows.

export interface Context {
  readonly db: Db;
  readonly userId: string;
}

interface Access extends Record<string, unknown> {
  readonly state: string;
  readonly grants: readonly { role: string; unitId: string | null }[];
}

async function accessOf(db: Db, userId: string): Promise<Access> {
  const { access, state, grants } = await q.accessRows(db, userId);
  return {
    ...access,
    state: state ?? 'unregistered',
    grants: grants.map((g) => ({ role: g.role, unitId: g.unit_id })),
  };
}

async function rowsOf(db: Db): Promise<CatalogRows> {
  return {
    registries: await q.registryRows(db),
    versions: await q.versionRows(db),
    fields: await q.fieldRows(db),
    categories: await q.categoryRows(db),
    fieldCategories: await q.fieldCategoryRows(db),
    units: await q.unitRows(db),
    documents: await q.documentRows(db),
    suppliers: await q.supplierRows(db),
    names: await q.nameRows(db),
    memberships: await q.membershipRows(db),
    identifiers: await q.identifierRows(db),
    candidates: await q.pendingCandidateRows(db),
    venues: await q.venueRows(db),
    contacts: await q.contactRows(db),
  };
}

export async function snapshot({ db, userId }: Context, knownVersion: string | null) {
  const access = await accessOf(db, userId);
  const version = await q.versionOf(db, userId, access);
  const result = { user_id: userId, access, version };
  if (access.state !== 'active' || access.member !== true) return result;
  if (knownVersion === version) return { ...result, unchanged: true as const };
  return { ...result, catalog: buildCatalog(await rowsOf(db)) };
}
