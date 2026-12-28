import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showSaved } from '../saved-message.ts';

const regions = () => document.querySelectorAll('#saved-message');

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('the "saved" line', () => {
  it('is announced in a region that is already on the page, and then leaves', () => {
    showSaved('התפקיד ניתן.');
    const region = regions()[0];
    expect(region?.getAttribute('role')).toBe('status');
    expect(region?.textContent).toBe('');
    vi.advanceTimersByTime(50);
    expect(region?.textContent).toBe('התפקיד ניתן.');
    vi.advanceTimersByTime(5000);
    expect(region?.textContent).toBe('');
  });

  it('shows only the latest save, for its full time', () => {
    showSaved('הראשון נשמר.');
    vi.advanceTimersByTime(4000);
    showSaved('השני נשמר.');
    vi.advanceTimersByTime(4000);
    expect(regions()).toHaveLength(1);
    expect(regions()[0]?.textContent).toBe('השני נשמר.');
  });
});
