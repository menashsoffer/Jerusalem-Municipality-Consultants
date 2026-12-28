// Whether the registry's name is the supplier's own (#517). The same rule as `matchLevel` of the
// identifiers screen (web/src/features/identifiers/model/match.ts): legal suffixes, quotes and
// punctuation say nothing about which company it is.
const NOISE = new Set(['בעמ', 'בע', 'מ', 'עמותה', 'עמותת', 'ltd', 'inc', 'חלצ']);

function bare(name: string): string {
  return name
    .normalize('NFKC')
    .toLocaleLowerCase('he')
    .replace(/["'״׳]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((word) => word && !NOISE.has(word))
    .join(' ');
}

export function sameName(supplier: string | null, registered: string | null): boolean {
  if (!supplier || !registered) return false;
  const ours = bare(supplier);
  return ours !== '' && ours === bare(registered);
}
