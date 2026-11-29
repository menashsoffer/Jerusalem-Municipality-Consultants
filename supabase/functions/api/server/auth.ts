import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

// Who is calling. A token reaches request.jwt.claims only after its signature, expiry,
// issuer and audience are checked here (server-layer guide, rule 1): forged claims would
// otherwise pass RLS as any user.

export interface Caller {
  readonly userId: string;
  readonly claims: JWTPayload;
}

export type Verify = (token: string) => Promise<Caller | null>;

export interface VerifierOptions {
  readonly keys: JWTVerifyGetKey;
  readonly issuer: string;
  /** Tests pass a fixed clock. */
  readonly now?: () => Date;
}

const ALGORITHMS = ['ES256', 'RS256'];

export function verifier(options: VerifierOptions): Verify {
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, options.keys, {
        issuer: options.issuer,
        audience: 'authenticated',
        algorithms: ALGORITHMS,
        ...(options.now ? { currentDate: options.now() } : {}),
      });
      if (typeof payload.sub !== 'string' || payload.role !== 'authenticated') return null;
      return { userId: payload.sub, claims: payload };
    } catch {
      return null;
    }
  };
}

/** The project's signing keys; jose caches them and refetches on an unknown key id. */
export function projectKeys(url: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(`${url}/auth/v1/.well-known/jwks.json`));
}

export function bearer(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/iu.exec(header ?? '');
  return match?.[1] ?? null;
}
