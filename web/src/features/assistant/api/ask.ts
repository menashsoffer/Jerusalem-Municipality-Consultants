import { freshToken, recoverSession } from '../../../data/rpc.ts';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../../../data/environment.ts';
import { readProposals, type Proposal } from '../model/proposal.ts';

/** The function's own limit (supabase/functions/_shared/assistant/messages.ts). */
export const MAX_QUESTION_LENGTH = 1000;
/** The function allows the model 50 seconds and runs up to five tool rounds. */
const ASK_TIMEOUT_MS = 90_000;

export const NOT_YET = 'העוזר עדיין לא זמין';
export const NO_ANSWER = 'לא התקבלה תשובה מהעוזר, נסו שוב בעוד רגע';

export type Reply =
  | { ok: true; text: string; proposals?: readonly Proposal[]; turn?: string }
  | { ok: false; text: string };

/** The function's Hebrew `error`, or nothing when the body is empty or not ours. */
async function errorText(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body.error === 'string' ? body.error : '';
  } catch {
    return '';
  }
}

async function answerOf(response: Response): Promise<Reply> {
  try {
    const body = (await response.json()) as {
      answer?: unknown;
      proposals?: unknown;
      turn?: unknown;
    };
    if (typeof body.answer === 'string' && body.answer !== '') {
      const proposals = readProposals(body.proposals);
      return {
        ok: true,
        text: body.answer,
        ...(proposals.length ? { proposals } : {}),
        ...(typeof body.turn === 'string' ? { turn: body.turn } : {}),
      };
    }
  } catch {
    /* A broken body is the same as no answer. */
  }
  return { ok: false, text: NO_ANSWER };
}

interface Asked {
  question: string;
  previous?: readonly string[];
}

async function send(asked: Asked, token: string, fetcher: typeof fetch): Promise<Response> {
  return fetcher(`${SUPABASE_URL}/functions/v1/assistant`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(asked),
    signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
  });
}

/**
 * Asks "מנש" one question. `previous` holds the ids of the turns it continues; the server reads
 * their text from its own log. Never throws: every failure becomes a Hebrew line in
 * the chat.
 */
export async function ask(
  question: string,
  previous: readonly string[] = [],
  fetcher: typeof fetch = fetch,
): Promise<Reply> {
  const trimmed = question.trim().slice(0, MAX_QUESTION_LENGTH);
  let token: string;
  let response: Response;
  try {
    token = await freshToken();
    response = await send(
      { question: trimmed, ...(previous.length ? { previous } : {}) },
      token,
      fetcher,
    );
  } catch {
    return { ok: false, text: NOT_YET };
  }
  if (response.ok) return answerOf(response);
  // Renews the session for the next question, or signs out when it cannot be renewed.
  if (response.status === 401) await recoverSession(token).catch(() => null);
  // Not deployed yet: the gateway answers 404 with its own body.
  if (response.status === 404) return { ok: false, text: NOT_YET };
  return { ok: false, text: (await errorText(response)) || NO_ANSWER };
}
