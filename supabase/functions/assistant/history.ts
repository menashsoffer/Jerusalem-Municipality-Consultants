import { rest } from '../_shared/http/rest.ts';
import type { Message } from '../_shared/assistant/model.ts';
import { subject } from './roles.ts';
import type { Turn } from './turn.ts';

/** How many earlier turns one question may carry. */
export const MAX_PREVIOUS = 5;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

/** The ids of the earlier turns; none when the field is absent, null when it is not valid. */
export function validPrevious(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_PREVIOUS) return null;
  const ids = (value as unknown[]).filter(
    (id): id is string => typeof id === 'string' && UUID.test(id),
  );
  return ids.length === value.length ? ids : null;
}

function messagesOf(row: unknown): Message[] {
  const { question, answer } = (row ?? {}) as { question?: unknown; answer?: unknown };
  // The text is removed after 90 days, and the model refuses an empty message.
  if (typeof question !== 'string' || typeof answer !== 'string') return [];
  if (question.trim() === '' || answer.trim() === '') return [];
  return [
    { role: 'user', content: question },
    { role: 'assistant', content: answer },
  ];
}

/**
 * The earlier turns as the log holds them, oldest first; null on any fault. The site sends ids and
 * never text, so it cannot plant an answer מנש did not give. An admin may read every user's turns,
 * so the caller's own id is part of the filter.
 */
export async function readHistory(turn: Turn): Promise<Message[] | null> {
  if (turn.previous.length === 0) return [];
  const sub = subject(turn.token);
  if (sub === null) return null;
  const path =
    `assistant_turns?select=question,answer&user_id=eq.${encodeURIComponent(sub)}` +
    `&id=in.(${turn.previous.join(',')})&order=created_at`;
  const call = { path, method: 'GET', as: { token: turn.token } } as const;
  const result = await rest(turn.env, call, turn.fetcher);
  if (result.status !== 200 || !Array.isArray(result.body)) return null;
  return (result.body as unknown[]).flatMap(messagesOf);
}
