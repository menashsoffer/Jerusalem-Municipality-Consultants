// How a step's link is shown (issue #496). Only web addresses open; an address the Excel file
// stored wrongly (such as "mailto:" followed by a site) is shown as text, never as a link.
import type { GuideLink, GuideStep } from '../api/guide.ts';

export const processPath = (id: number) => `/guide/process/${String(id)}`;
export const stepAnchor = (id: number) => `step-${String(id)}`;

export const LINK_LABELS: Readonly<Record<string, string>> = {
  document: 'מסמך או טופס',
  internal: 'מערכת פנימית (נפתחת רק מרשת העירייה)',
  portal: 'הפורטל העירוני',
  external: 'אתר חיצוני',
};

export function safeUrl(link: Pick<GuideLink, 'url'>): string | null {
  if (!link.url) return null;
  try {
    const url = new URL(link.url);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export interface ShownLink {
  readonly url: string;
  readonly label: string;
  /** Opens only inside the municipality's network. */
  readonly inside: boolean;
  readonly document: boolean;
}

const HEBREW = /[א-ת]/u;

/** The name of a file of the city's portal, which says more than "a document". */
function fileName(url: string): string | null {
  const last = new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '';
  try {
    const name = decodeURIComponent(last).replace(/\.\w+$/u, '');
    return HEBREW.test(name) ? name : null;
  } catch {
    return null;
  }
}

function shortLabel(kind: string, url: string, step: GuideStep): string {
  if (kind === 'document') return 'לטופס';
  if (kind === 'internal') return step.kind === 'signatures' ? 'לחיתום דיגיטלי' : 'למערכת';
  if (kind === 'portal') return fileName(url) ?? 'לפורטל העירוני';
  return 'לאתר';
}

/** The links of a walk screen in a few words each. Two different links never share a name. */
export function shownLinks(links: readonly GuideLink[], step: GuideStep): ShownLink[] {
  const shown = links.flatMap((link) => {
    const url = link.kind === 'process' ? null : safeUrl(link);
    return url ? [{ url, kind: link.kind, label: shortLabel(link.kind, url, step) }] : [];
  });
  const once = shown.filter((link, i) => shown.findIndex((other) => other.url === link.url) === i);
  return once.map(({ url, kind, label }, i) => {
    const same = once.filter((other) => other.label === label);
    const number = once.slice(0, i + 1).filter((other) => other.label === label).length;
    return {
      url,
      label: same.length > 1 ? `${label} ${String(number)}` : label,
      inside: kind === 'internal',
      document: kind === 'document',
    };
  });
}

/** The processes a step leads on to, each once. */
export function nextProcesses(links: readonly GuideLink[], stepId: number): number[] {
  const ids = links.filter((link) => link.step_id === stepId && link.kind === 'process');
  return [...new Set(ids.flatMap((link) => (link.process_id === null ? [] : [link.process_id])))];
}
