export interface PendingCandidate {
  readonly candidate_id: string;
  readonly supplier_id: string;
  /** null when the caller may not read the supplier row. */
  readonly supplier_name: string | null;
  readonly scheme: string;
  readonly value: string;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function nameOf(supplier: unknown): string | null {
  if (typeof supplier !== 'object' || supplier === null) return null;
  const name = (supplier as Record<string, unknown>).display_name;
  return isText(name) ? name : null;
}

/** Map identifier_candidates rows to the tool output, dropping malformed rows. */
export function shapeCandidates(data: unknown): PendingCandidate[] {
  if (!Array.isArray(data)) return [];
  const out: PendingCandidate[] = [];
  for (const row of data as (Record<string, unknown> | null)[]) {
    const { id, supplier_id: supplierId, supplier, scheme, value } = row ?? {};
    if (isText(id) && isText(supplierId) && isText(scheme) && isText(value)) {
      const name = nameOf(supplier);
      out.push({ candidate_id: id, supplier_id: supplierId, supplier_name: name, scheme, value });
    }
  }
  return out;
}
