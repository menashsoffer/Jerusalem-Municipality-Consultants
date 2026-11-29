import type { LoaderFunctionArgs } from 'react-router';
import { identity, freshToken, type Identity } from '../../../data/rpc.ts';
import { api } from '../../../data/api.ts';
import { z } from '../../../data/zod.ts';
import { DataError } from '../../../data/client.ts';
import { mayWriteUnit } from '../../../data/access.ts';
import { detail, getCatalogState } from '../../../data/site.ts';
import { israelToday } from '../../../lib/dates.ts';
import { cleanIds, replaceShortlist, shortlistIds } from '../../../lib/shortlist.ts';
import { pickedSupplier, type PickedSupplier } from '../model/engagement.ts';
import type { Draft } from '../model/result.ts';
import type { Channel } from '../model/approaches.ts';
import { savedChanged } from './saved.ts';
import '../model/approach-reasons.ts';

const lastSchema = z.array(z.object({ supplierId: z.string(), lastOn: z.iso.date() }));

/** A shared link names its suppliers; otherwise the list picked in this tab is used. */
function pickedIds(url: URL): string[] {
  const shared = url.searchParams.get('suppliers');
  if (shared === null) return [...shortlistIds()];
  const ids = cleanIds(shared.split(','));
  replaceShortlist(ids);
  return ids;
}

async function loadSuppliers(ids: string[]): Promise<PickedSupplier[]> {
  if (!ids.length) return [];
  const token = await freshToken();
  const [details, last] = await Promise.all([
    Promise.all(ids.map((id) => detail(token, id).catch(() => null))),
    api({ path: 'approaches/last', body: { suppliers: ids } }, lastSchema),
  ]);
  const lastOn = new Map(last.map((row) => [row.supplierId, row.lastOn]));
  return details
    .filter((d) => d !== null)
    .map((d) => pickedSupplier(d, lastOn.get(d.supplier.id) ?? null));
}

export async function loadEngagement(args: LoaderFunctionArgs) {
  return loadEngagementFor(args, await identity());
}

/** For a caller that already knows who is signed in; a second identity() would race the first. */
export async function loadEngagementFor({ request }: LoaderFunctionArgs, who: Identity) {
  if (who.access.state !== 'active' || !who.access.member) throw new DataError(403);
  const suppliers = await loadSuppliers(pickedIds(new URL(request.url)));
  const units = (getCatalogState()?.catalog?.units ?? []).filter((unit) =>
    mayWriteUnit(who.access, unit.id),
  );
  return { suppliers, units, today: israelToday() };
}
export type EngagementData = Awaited<ReturnType<typeof loadEngagement>>;

export interface SavedDraft extends Draft {
  unit_id: string;
  subject: string;
}

export async function saveRequest(draft: SavedDraft): Promise<string> {
  const body = {
    unitId: draft.unit_id,
    subject: draft.subject,
    estimatedValue: draft.estimated_value,
    valueIncludesVat: draft.value_includes_vat,
    requestedExemption: draft.requested_exemption,
  };
  const { id } = await api({ path: 'engagements/create', body }, z.object({ id: z.string() }));
  void savedChanged();
  return id;
}

export interface Approaching {
  request: string;
  suppliers: string[];
  channel: Channel;
  /** YYYY-MM-DD, or null for a channel that needs no deadline. */
  respondBy: string | null;
}

/** Records the approaches; the database checks the deadline and who may record them. */
export function recordApproaches({ respondBy, ...rest }: Approaching): Promise<number> {
  const count = z.object({ count: z.number().int() }).transform((c) => c.count);
  return api({ path: 'approaches/record', body: { ...rest, respondBy } }, count);
}
