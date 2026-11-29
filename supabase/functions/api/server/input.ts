import type { ZodType } from 'zod';

import { ApiError } from './errors.ts';

// A request body, read as JSON and checked against its schema. Body that is not JSON is
// the caller's mistake, so it answers 400 like any other bad input (server-layer guide, rule 9).

const BAD_INPUT = { status: 400, code: 'invalid_input', message: 'invalid:input' };

export async function input<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(BAD_INPUT);
  }
  return schema.parse(body);
}
