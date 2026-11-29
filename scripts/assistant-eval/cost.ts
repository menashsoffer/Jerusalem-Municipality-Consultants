export interface TokenUsage {
  input: number;
  cachedInput: number;
  output: number;
}

interface Price {
  input: number;
  output: number;
}

// USD per million tokens (spec section 6). Cached input is charged at the input rate.
export const PRICES: Readonly<Record<string, Price>> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
};

export function costOf(model: string, usage: TokenUsage): number {
  const price = Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  if (!price) throw new Error(`Unknown model id: "${model}"`);
  const inputTokens = usage.input + usage.cachedInput;
  return (inputTokens * price.input + usage.output * price.output) / 1_000_000;
}
