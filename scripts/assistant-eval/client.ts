import type { TokenUsage } from './cost.ts';

export interface ClientOptions {
  apiKey: string;
  model: string;
  system: string;
  question: string;
  maxTokens?: number;
}

export type ClientError =
  | { kind: 'http'; status: number; message?: string }
  | { kind: 'network'; message: string }
  | { kind: 'bad_response'; message: string };

export type ClientResult =
  { ok: true; answer: string; usage: TokenUsage } | { ok: false; error: ClientError };

export type FetchLike = typeof fetch;

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const DEFAULT_MAX_TOKENS = 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function badResponse(message: string): ClientResult {
  return { ok: false, error: { kind: 'bad_response', message } };
}

function parseBody(body: unknown): ClientResult {
  if (!isRecord(body) || !Array.isArray(body.content) || !isRecord(body.usage)) {
    return badResponse('Unexpected response shape');
  }
  const texts: string[] = [];
  for (const block of body.content) {
    if (isRecord(block) && block.type === 'text' && typeof block.text === 'string') {
      texts.push(block.text);
    }
  }
  const usage = body.usage;
  return {
    ok: true,
    answer: texts.join(''),
    usage: {
      input: count(usage.input_tokens),
      cachedInput: count(usage.cache_read_input_tokens),
      output: count(usage.output_tokens),
    },
  };
}

const MAX_ERROR_LENGTH = 200;

async function httpError(response: Response): Promise<ClientResult> {
  const status = response.status;
  try {
    const body: unknown = await response.json();
    const detail = isRecord(body) && isRecord(body.error) ? body.error : undefined;
    if (detail && typeof detail.message === 'string') {
      const type = typeof detail.type === 'string' ? `${detail.type}: ` : '';
      const message = `${type}${detail.message}`.slice(0, MAX_ERROR_LENGTH);
      return { ok: false, error: { kind: 'http', status, message } };
    }
  } catch {
    // The body is not JSON; the status alone is reported.
  }
  return { ok: false, error: { kind: 'http', status } };
}

function buildRequest(options: ClientOptions): RequestInit {
  return {
    method: 'POST',
    headers: {
      'x-api-key': options.apiKey,
      'anthropic-version': API_VERSION,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model,
      max_tokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
      system: [{ type: 'text', text: options.system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: options.question }],
    }),
  };
}

export async function sendQuestion(
  options: ClientOptions,
  fetchImpl: FetchLike = globalThis.fetch,
): Promise<ClientResult> {
  let response: Response;
  try {
    response = await fetchImpl(API_URL, buildRequest(options));
  } catch (error) {
    return { ok: false, error: { kind: 'network', message: String(error) } };
  }
  if (!response.ok) return httpError(response);
  try {
    return parseBody(await response.json());
  } catch {
    return badResponse('Response body is not valid JSON');
  }
}
