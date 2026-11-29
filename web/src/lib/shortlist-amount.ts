import { useSyncExternalStore } from 'react';

// The estimated amount typed next to the shortlist, kept for the browser tab only.

const KEY = 'consultants-shortlist-amount-v1';
/** The same limit as the check-route schema. */
export const AMOUNT_MAX = 999_999_999_999;
const listeners = new Set<() => void>();

/** A whole non-negative number within the limit, or null. */
export function parseAmount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return null;
  return value >= 0 && value <= AMOUNT_MAX ? value : null;
}

export function formatAmount(value: number | null): string {
  return value === null ? '' : value.toLocaleString('en-US');
}

export function storedAmount(): number | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw === null ? null : parseAmount(JSON.parse(raw));
  } catch {
    return null;
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** Keeps only the digits of what was typed; nothing usable removes the stored value. */
export function setAmount(typed: string): void {
  const digits = typed.replace(/\D/gu, '');
  const value = digits ? parseAmount(Number(digits)) : null;
  try {
    if (value === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; the amount is then not kept.
  }
  notify();
}

export function clearAmount(): void {
  setAmount('');
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAmount(): number | null {
  return useSyncExternalStore(subscribe, storedAmount, () => null);
}
