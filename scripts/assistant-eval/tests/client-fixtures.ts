import type { FetchLike } from '../client.ts';

export interface RecordedCall {
  url: string;
  init: RequestInit;
}

export function okBody(text: string, usage: Record<string, number> = {}): unknown {
  return {
    content: [{ type: 'text', text }],
    usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 5, ...usage },
  };
}

export function mockFetch(respond: () => Response | Promise<Response>): {
  fetchImpl: FetchLike;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const fetchImpl = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve().then(respond);
  }) as unknown as FetchLike;
  return { fetchImpl, calls };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

export interface SentRequest {
  headers: Record<string, string>;
  method: string;
  body: {
    model: string;
    max_tokens: number;
    system: unknown;
    messages: { role: string; content: string }[];
  };
}

export function sent(calls: RecordedCall[]): SentRequest {
  const init = calls[0]?.init;
  if (!init) throw new Error('fetch was not called');
  return {
    headers: init.headers as Record<string, string>,
    method: init.method ?? '',
    body: JSON.parse(init.body as string) as SentRequest['body'],
  };
}
