// The call added on 25.11 (deciding a registry membership), kept apart
// so rpc.ts stays in size.
export interface RegistryRpc {
  decide_membership: { membership: string; approve: boolean; note: string | null };
}

declare module '../database.types.ts' {
  interface PublicFunctions {
    decide_membership: { Args: RegistryRpc['decide_membership']; Returns: null };
  }
}
