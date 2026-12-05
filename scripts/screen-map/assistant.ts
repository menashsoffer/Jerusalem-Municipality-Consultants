// Splits a screen's server calls into those the site assistant also covers and those it does not.
export type Covers = Readonly<
  Record<string, { readonly rpc: readonly string[]; readonly api: readonly string[] }>
>;

export interface AssistantField {
  /** Covered call -> names of the tools that cover it. */
  covered: { rpc: Record<string, string[]>; api: Record<string, string[]> };
  missing: { rpc: string[]; api: string[] };
}

type Kind = 'rpc' | 'api';

function toolsFor(kind: Kind, call: string, covers: Covers): string[] {
  return Object.keys(covers)
    .filter((tool) => covers[tool]?.[kind].includes(call))
    .sort();
}

export function assistantField(
  server: { rpc: readonly string[]; api: readonly string[] },
  covers: Covers,
): AssistantField {
  const field: AssistantField = {
    covered: { rpc: {}, api: {} },
    missing: { rpc: [], api: [] },
  };
  for (const kind of ['rpc', 'api'] as const) {
    for (const call of [...server[kind]].sort()) {
      const tools = toolsFor(kind, call, covers);
      if (tools.length > 0) field.covered[kind][call] = tools;
      else field.missing[kind].push(call);
    }
  }
  return field;
}
