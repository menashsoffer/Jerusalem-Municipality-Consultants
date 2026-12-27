// How a step's link is shown (issue #496). Only web addresses open; an address the Excel file
// stored wrongly (such as "mailto:" followed by a site) is shown as text, never as a link.
import type { GuideLink } from '../api/guide.ts';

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
