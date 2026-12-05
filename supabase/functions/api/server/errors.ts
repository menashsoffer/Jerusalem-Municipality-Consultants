import { ZodError, type ZodType } from 'zod';

// One translation from a failure to an answer (server-layer guide, rule 12). The body keeps
// the conventions web/src/data/client.ts reads: `invalid:<key>` for a refused content rule,
// `reason:<key>` for a business refusal. Nothing internal (SQL, stack, table) leaves here.

export interface Failure {
  readonly status: number;
  readonly code: string;
  readonly message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(failure: Failure) {
    super(failure.message);
    this.status = failure.status;
    this.code = failure.code;
  }
}

/** PostgreSQL error codes our SQL raises, and the HTTP status PostgREST gives them. */
const SQL_STATUS: Readonly<Record<string, number>> = {
  '22023': 400,
  '23514': 400,
  P0001: 400,
  '42501': 403,
  P0002: 404,
  '23505': 409,
  '54000': 429,
};

const SERVER: Failure = { status: 500, code: 'server', message: 'system' };

function sqlFailure(error: { code: string; message: string }): Failure | null {
  const status = SQL_STATUS[error.code];
  if (status === undefined) return null;
  const known = /^(invalid|reason):[a-z_]+$/u.test(error.message);
  const message = known ? error.message : status === 403 ? 'Not authorized' : 'Request refused';
  return { status, code: error.code, message };
}

function hasSqlCode(error: unknown): error is { code: string; message: string } {
  if (!(error instanceof Error) || !('code' in error)) return false;
  return typeof error.code === 'string' && /^[0-9A-Z]{5}$/u.test(error.code);
}

export function toFailure(error: unknown): Failure {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) {
    return { status: 400, code: 'invalid_input', message: 'invalid:input' };
  }
  if (hasSqlCode(error)) return sqlFailure(error) ?? SERVER;
  return SERVER;
}

/**
 * The answer, checked against its schema. A mismatch is our fault, not the caller's, so it
 * answers 500 rather than the 400 that a bad input gets.
 */
export function output<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(SERVER);
  return result.data;
}

/** A refused content or state rule, answered like the same refusal raised in SQL. */
export function invalid(key: string): ApiError {
  return new ApiError({ status: 400, code: '22023', message: `invalid:${key}` });
}

/** The caller may not do this; RLS or a role check said no. */
export function forbidden(): ApiError {
  return new ApiError({ status: 403, code: '42501', message: 'Not authorized' });
}

/** Missing, or hidden from the caller by RLS; the two look the same on purpose. */
export function notFound(): ApiError {
  return new ApiError({ status: 404, code: 'P0002', message: 'Request refused' });
}
