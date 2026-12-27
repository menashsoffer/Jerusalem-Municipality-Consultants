import { costOf } from '../_shared/assistant/cost.ts';
import { HELP_PACK } from '../_shared/assistant/help-pack.ts';
import {
  MODEL,
  QUOTA_MESSAGES,
  QUOTA_STATUS,
  SIGN_IN,
  SYSTEM_FAULT,
  TOOL_RULES,
  UNAVAILABLE,
} from '../_shared/assistant/messages.ts';
import { runLoop } from '../_shared/assistant/loop.ts';
import type { ServerEnv } from '../_shared/http/env.ts';
import { failure, json } from '../_shared/http/respond.ts';
import { failedStatus, rest } from '../_shared/http/rest.ts';
import { readHistory } from './history.ts';
import { readRoleLine, subject } from './roles.ts';

export interface Turn {
  readonly env: ServerEnv;
  readonly apiKey: string;
  readonly token: string;
  readonly question: string;
  /** Ids of the earlier turns this question continues. */
  readonly previous: readonly string[];
  readonly fetcher: typeof fetch;
}

interface Quota {
  readonly allowed: boolean;
  readonly reason: string | null;
}

async function checkQuota(turn: Turn): Promise<Response | null> {
  const { env, token, fetcher } = turn;
  const result = await rest(env, { path: 'rpc/assistant_quota', body: {}, as: { token } }, fetcher);
  const [quota] = Array.isArray(result.body) ? (result.body as Quota[]) : [];
  if (result.status !== 200 || !quota) {
    return result.status === 401 ? failure(SIGN_IN, 401) : failureOf(failedStatus(result));
  }
  if (quota.allowed) return null;
  const reason = quota.reason ?? '';
  return failure(QUOTA_MESSAGES[reason] ?? UNAVAILABLE, QUOTA_STATUS[reason] ?? 403);
}

function failureOf(status: number): Response {
  return status === 401 ? failure(SIGN_IN, 401) : failure(UNAVAILABLE, status === 403 ? 403 : 502);
}

/** The id of the logged turn; the site sends it back with the next question. */
function savedId(body: unknown): string | null {
  const [row] = Array.isArray(body) ? (body as { id?: unknown }[]) : [];
  return typeof row?.id === 'string' ? row.id : null;
}

export { subject };

export async function answer(turn: Turn): Promise<Response> {
  const refused = await checkQuota(turn);
  if (refused) return refused;
  const [roleLine, history] = await Promise.all([readRoleLine(turn), readHistory(turn)]);
  if (roleLine === null || history === null) return failure(SYSTEM_FAULT, 502);
  const { env, token, fetcher } = turn;
  const model = await runLoop(
    {
      apiKey: turn.apiKey,
      system: `${HELP_PACK}\n\n${TOOL_RULES}`,
      question: turn.question,
      roleLine,
      history,
      tools: { env, token, fetcher },
    },
    fetcher,
  );
  if (!model.ok) return failure(UNAVAILABLE, 502);
  const row = {
    user_id: subject(turn.token),
    model: MODEL,
    question: turn.question,
    answer: model.answer,
    input_tokens: model.usage.input,
    cached_input_tokens: model.usage.cachedInput,
    output_tokens: model.usage.output,
    cost_usd: costOf(model.usage),
    tools: model.tools,
  };
  const call = { path: 'assistant_turns', body: row, as: 'service' } as const;
  const saved = await rest(turn.env, call, turn.fetcher);
  if (saved.status !== 201) return failure(SYSTEM_FAULT, 502);
  return json({ answer: model.answer, proposals: model.proposals, turn: savedId(saved.body) });
}
