import styles from './saved-message.module.css';

const REGION_ID = 'saved-message';
const SHOWN_MS = 5000;
let timer: ReturnType<typeof setTimeout> | undefined;

function region(): HTMLElement {
  const existing = document.getElementById(REGION_ID);
  if (existing) return existing;
  const created = document.createElement('p');
  created.id = REGION_ID;
  created.className = styles.message ?? '';
  created.setAttribute('role', 'status');
  document.body.append(created);
  return created;
}

/**
 * One short line at the bottom of the screen after a save, approval or rejection (DESIGN.md 6.8).
 * It lives outside React, so it stays when the row or dialog that was decided leaves the screen.
 * An error never goes here: it stays beside what has to be fixed.
 */
export function showSaved(text: string): void {
  const element = region();
  clearTimeout(timer);
  element.textContent = '';
  // A screen reader announces a change in a region it already knows: the text comes a tick later.
  timer = setTimeout(() => {
    element.textContent = text;
    timer = setTimeout(() => {
      element.textContent = '';
    }, SHOWN_MS);
  }, 50);
}
