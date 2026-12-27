import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { ask, type Reply } from './api/ask.ts';

/** The function accepts up to this many (supabase/functions/assistant/history.ts). */
export const MAX_PREVIOUS = 5;

export interface Line {
  id: number;
  from: 'user' | 'bot';
  reply: Reply;
}

export interface Conversation {
  lines: Line[];
  waiting: boolean;
  send: (question: string) => Promise<void>;
}

function useLines(asker: typeof ask): Conversation {
  const [lines, setLines] = useState<Line[]>([]);
  const [waiting, setWaiting] = useState(false);
  const next = useRef(0);
  /** The logged turns of this conversation, so the next question continues them. */
  const turns = useRef<string[]>([]);
  async function send(question: string): Promise<void> {
    const id = next.current;
    next.current += 2;
    setLines((all) => [...all, { id, from: 'user', reply: { ok: true, text: question } }]);
    setWaiting(true);
    const reply = await asker(question, turns.current);
    if (reply.ok && reply.turn) {
      turns.current = [...turns.current, reply.turn].slice(-MAX_PREVIOUS);
    }
    setLines((all) => [...all, { id: id + 1, from: 'bot', reply }]);
    setWaiting(false);
  }
  return { lines, waiting, send };
}

const Shared = createContext<Conversation | null>(null);

/**
 * One conversation for the whole visit: the chat home, the side panel and the dialog all show
 * and continue it. It lives in memory only; a reload starts a new one.
 */
export function ConversationProvider({
  asker = ask,
  children,
}: {
  asker?: typeof ask;
  children: ReactNode;
}) {
  const conversation = useLines(asker);
  return <Shared.Provider value={conversation}>{children}</Shared.Provider>;
}

/** True while מנש works on an answer in the shared conversation. */
export function useThinking(): boolean {
  return useContext(Shared)?.waiting ?? false;
}

/** The shared conversation, or one of this chat's own outside a provider (as in tests). */
export function useConversation(asker: typeof ask): Conversation {
  const own = useLines(asker);
  return useContext(Shared) ?? own;
}
