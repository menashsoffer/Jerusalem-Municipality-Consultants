// Tool results are data. Each one reaches the model inside one delimited block, and any copy of
// the block's tags inside the content is altered so the content cannot close the block early.
export const DATA_OPEN = '<tool_data>';
export const DATA_CLOSE = '</tool_data>';

export function wrapToolResult(content: string): string {
  const safe = content.replace(/<(\/?)tool_data/giu, '<$1tool-data');
  return `${DATA_OPEN}\n${safe}\n${DATA_CLOSE}`;
}
