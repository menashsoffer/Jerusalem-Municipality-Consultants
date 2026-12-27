import { BAD_REQUEST, MAX_QUESTION_LENGTH, SIGN_IN } from '../_shared/assistant/messages.ts';
import { serverEnv, type ServerEnv } from '../_shared/http/env.ts';
import { bearerToken, failure, preflight, readObject } from '../_shared/http/respond.ts';
import { validPrevious } from './history.ts';
import { answer } from './turn.ts';

// POST { question, previous? } with the caller's token; `previous` holds the ids of the earlier
// turns of this conversation (history.ts). Answers from the help pack and read tools that run
// with that token (_shared/assistant/tools.ts).

declare const Deno: {
  serve: (handler: (request: Request) => Promise<Response>) => void;
  env: { get: (name: string) => string | undefined };
};

export interface Context {
  readonly env: ServerEnv | null;
  readonly apiKey: string | undefined;
  readonly fetcher: typeof fetch;
}

function validQuestion(body: Record<string, unknown> | null): string | null {
  const question = body?.question;
  const ok =
    typeof question === 'string' && question.length > 0 && question.length <= MAX_QUESTION_LENGTH;
  return ok ? question : null;
}

export async function handle(request: Request, ctx: Context): Promise<Response> {
  const early = preflight(request);
  if (early) return early;
  if (request.method !== 'POST') return failure(BAD_REQUEST, 400);
  const body = await readObject(request);
  const question = validQuestion(body);
  const previous = validPrevious(body?.previous);
  if (question === null || previous === null) return failure(BAD_REQUEST, 400);
  const token = bearerToken(request);
  if (!token) return failure(SIGN_IN, 401);
  const { env, apiKey, fetcher } = ctx;
  if (!env || !apiKey) return failure('Server not configured', 503);
  return answer({ env, apiKey, token, question, previous, fetcher });
}

if (typeof Deno !== 'undefined') {
  const env = serverEnv((name) => Deno.env.get(name));
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  Deno.serve((request) => handle(request, { env, apiKey, fetcher: fetch }));
}
