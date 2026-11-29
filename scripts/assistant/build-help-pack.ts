// Writes supabase/functions/_shared/assistant/help-pack.ts from the help pack markdown.
// Run by hand after editing the markdown: node scripts/assistant/build-help-pack.ts
import { readFileSync, writeFileSync } from 'node:fs';

export const SOURCE = 'documentation/assistant/help-pack-he.md';
export const TARGET = 'supabase/functions/_shared/assistant/help-pack.ts';

export function render(markdown: string): string {
  const body = markdown.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${');
  return (
    `// Generated from ${SOURCE}\n// by scripts/assistant/build-help-pack.ts. Do not edit by hand.\n` +
    `export const HELP_PACK = \`${body}\`;\n`
  );
}

if (import.meta.main) {
  writeFileSync(TARGET, render(readFileSync(SOURCE, 'utf8')));
}
