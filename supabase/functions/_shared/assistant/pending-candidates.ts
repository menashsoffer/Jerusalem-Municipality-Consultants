export interface PendingCandidate {
  readonly candidate_id: string;
  readonly supplier_id: string;
  readonly scheme: string;
  readonly value: string;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

/** Map identifier_candidates rows to the tool output, dropping malformed rows. */
export function shapeCandidates(data: unknown): PendingCandidate[] {
  if (!Array.isArray(data)) return [];
  const out: PendingCandidate[] = [];
  for (const row of data as (Record<string, unknown> | null)[]) {
    const { id, supplier_id: supplierId, scheme, value } = row ?? {};
    if (isText(id) && isText(supplierId) && isText(scheme) && isText(value)) {
      out.push({ candidate_id: id, supplier_id: supplierId, scheme, value });
    }
  }
  return out;
}
