// Claude Haiku 5.5 prices in USD per million tokens.
export const PRICE_INPUT = 0.1;
export const PRICE_CACHED_INPUT = 0.01;
export const PRICE_OUTPUT = 0.5;

export interface Usage {
  readonly input: number;
  readonly cachedInput: number;
  readonly output: number;
}

const PER_MILLION = 1_000_000;
const DECIMALS = 1_000_000;

export function costOf(usage: Usage): number {
  const raw =
    usage.input * PRICE_INPUT +
    usage.cachedInput * PRICE_CACHED_INPUT +
    usage.output * PRICE_OUTPUT;
  return Math.round((raw / PER_MILLION) * DECIMALS) / DECIMALS;
}
