import type { Membership } from '../../../catalog-model.ts';

export type RegistrationState = 'valid' | 'undated' | 'future' | 'expired' | 'closed';
export interface Registration {
  state: RegistrationState;
  /** The end date, or the start date of a registration that has not started. */
  date: string | null;
  /** The memberships, with the one that decided the state first. */
  memberships: Membership[];
}

function stateOf(m: Membership, today: string): RegistrationState {
  if (m.registryClosed) return 'closed';
  if (m.validUntil === null) return 'undated';
  if (m.validUntil < today) return 'expired';
  return m.validFrom !== null && m.validFrom > today ? 'future' : 'valid';
}

/** The supplier page's order (features/supplier/model/verdict.ts), so the two never disagree. */
const ORDER: readonly RegistrationState[] = ['valid', 'undated', 'future', 'expired', 'closed'];

/** Is the supplier registered now, judged over all its registries rather than the first one. */
export function registration(memberships: readonly Membership[], today: string): Registration {
  const ranked = memberships
    .map((m) => ({ m, state: stateOf(m, today) }))
    .sort(
      (a, b) =>
        ORDER.indexOf(a.state) - ORDER.indexOf(b.state) ||
        (b.m.validUntil ?? '').localeCompare(a.m.validUntil ?? ''),
    );
  const [best] = ranked;
  const state = best?.state ?? 'closed';
  return {
    state,
    date: (state === 'future' ? best?.m.validFrom : best?.m.validUntil) ?? null,
    memberships: ranked.map((r) => r.m),
  };
}
