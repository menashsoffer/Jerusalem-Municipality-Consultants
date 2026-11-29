import type { Usage } from './cost.ts';
import { MAX_TOKENS, MODEL } from './messages.ts';
import type { ToolDefinition } from './tools.ts';

export interface Message {
  readonly role: 'user' | 'assistant';
  readonly content: unknown;
}

export interface ModelOptions {
  readonly apiKey: string;
  readonly system: string;
  readonly messages: readonly Message[];
  readonly tools: readonly ToolDefinition[];
}

export interface ToolUse {
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
}

export type ModelResult =
  | {
      readonly ok: true;
      readonly answer: string;
      readonly usage: Usage;
      readonly content: unknown[];
      readonly stopReason: string;
      readonly toolUses: ToolUse[];
    }
  | { readonly ok: false };

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const TIMEOUT_MS = 50_000;

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function textOf(blocks: unknown[]): string {
  const texts = blocks.map((block) => {
    const parsed = record(block);
    return parsed?.type === 'text' && typeof parsed.text === 'string' ? parsed.text : '';
  });
  return texts.join('');
}

function toolUsesOf(blocks: unknown[]): ToolUse[] {
  const uses: ToolUse[] = [];
  for (const block of blocks) {
    const parsed = record(block);
    if (parsed?.type === 'tool_use' && typeof parsed.id === 'string') {
      uses.push({ id: parsed.id, name: String(parsed.name), input: parsed.input });
    }
  }
  return uses;
}

function parse(body: unknown): ModelResult {
  const parsed = record(body);
  const usage = record(parsed?.usage);
  if (!parsed || !usage || !Array.isArray(parsed.content)) return { ok: false };
  const answer = textOf(parsed.content);
  const toolUses = toolUsesOf(parsed.content);
  if (answer === '' && toolUses.length === 0) return { ok: false };
  return {
    ok: true,
    answer,
    content: parsed.content,
    stopReason: typeof parsed.stop_reason === 'string' ? parsed.stop_reason : '',
    toolUses,
    usage: {
      input: count(usage.input_tokens) + count(usage.cache_creation_input_tokens),
      cachedInput: count(usage.cache_read_input_tokens),
      output: count(usage.output_tokens),
    },
  };
}

/** One Messages API call. Failures carry no upstream text, so nothing can leak to the caller. */
export async function askModel(options: ModelOptions, fetcher: typeof fetch): Promise<ModelResult> {
  try {
    const response = await fetcher(API_URL, {
      method: 'POST',
      headers: {
        'x-api-key': options.apiKey,
        'anthropic-version': API_VERSION,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: [{ type: 'text', text: options.system, cache_control: { type: 'ephemeral' } }],
        messages: options.messages,
        tools: options.tools,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok ? parse(await response.json()) : { ok: false };
  } catch {
    return { ok: false };
  }
}
