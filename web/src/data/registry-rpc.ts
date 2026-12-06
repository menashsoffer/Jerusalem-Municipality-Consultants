// The calls added on 25.11 (deciding a registry membership, awarding a request), kept apart
// so rpc.ts stays in size.
export interface RegistryRpc {
  decide_membership: { membership: string; approve: boolean; note: string | null };
  award_engagement_request: { request: string; approach: string; note: string | null };
}

declare module '../database.types.ts' {
  interface PublicFunctions {
    decide_membership: { Args: RegistryRpc['decide_membership']; Returns: null };
    award_engagement_request: { Args: RegistryRpc['award_engagement_request']; Returns: null };
  }
}
