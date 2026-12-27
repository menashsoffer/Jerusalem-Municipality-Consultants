import type { Usage } from './cost.ts';
import { wrapToolResult } from './data-block.ts';
import { COULD_NOT_FINISH, MAX_ROUNDS, userMessage } from './messages.ts';
import { askModel, type Message, type ToolUse } from './model.ts';
import { runTool, TOOLS, type ToolContext, type ToolOutput } from './tools.ts';
import { isProposalTool, MAX_PROPOSALS, type Proposal } from './proposals.ts';

export interface LoopOptions {
  readonly apiKey: string;
  readonly system: string;
  readonly question: string;
  /** Earlier questions and answers of the same conversation, oldest first. */
  readonly history?: readonly Message[];
  readonly tools: ToolContext;
  /** Defaults to the admin line; the evaluation passes the role it signs in as. */
  readonly roleLine?: string;
  /** Sees every tool result, for the evaluation's permission check. */
  readonly onTool?: (name: string, output: ToolOutput) => void;
}

export type LoopResult =
  | {
      readonly ok: true;
      readonly answer: string;
      readonly usage: Usage;
      readonly tools: string[];
      /** Actions the model proposed; the user confirms each one on a card in the site. */
      readonly proposals: Proposal[];
    }
  | { readonly ok: false };

function add(a: Usage, b: Usage): Usage {
  return {
    input: a.input + b.input,
    cachedInput: a.cachedInput + b.cachedInput,
    output: a.output + b.output,
  };
}

async function results(
  uses: readonly ToolUse[],
  options: LoopOptions,
  proposals: Proposal[],
): Promise<unknown[]> {
  return Promise.all(
    uses.map(async (use) => {
      const out = await runTool(use.name, use.input, options.tools);
      options.onTool?.(use.name, out);
      if (isProposalTool(use.name) && !out.isError && proposals.length < MAX_PROPOSALS) {
        proposals.push(JSON.parse(out.content) as Proposal);
      }
      const block = {
        type: 'tool_result',
        tool_use_id: use.id,
        content: wrapToolResult(out.content),
      };
      return out.isError ? { ...block, is_error: true } : block;
    }),
  );
}

/** Up to MAX_ROUNDS model calls; tools run as the caller, usage is summed over rounds. */
export async function runLoop(options: LoopOptions, fetcher: typeof fetch): Promise<LoopResult> {
  const messages: Message[] = [
    ...(options.history ?? []),
    { role: 'user', content: userMessage(options.question, options.roleLine) },
  ];
  let usage: Usage = { input: 0, cachedInput: 0, output: 0 };
  let lastText = '';
  const tools: string[] = [];
  const proposals: Proposal[] = [];
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { apiKey, system } = options;
    const model = await askModel({ apiKey, system, messages, tools: TOOLS }, fetcher);
    if (!model.ok) return { ok: false };
    usage = add(usage, model.usage);
    if (model.answer !== '') lastText = model.answer;
    if (model.stopReason !== 'tool_use' || model.toolUses.length === 0) {
      return { ok: true, answer: model.answer, usage, tools, proposals };
    }
    for (const use of model.toolUses) if (!tools.includes(use.name)) tools.push(use.name);
    messages.push({ role: 'assistant', content: model.content });
    messages.push({ role: 'user', content: await results(model.toolUses, options, proposals) });
  }
  return { ok: true, answer: lastText || COULD_NOT_FINISH, usage, tools, proposals };
}
