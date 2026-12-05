import { afterEach, describe, expect, it, vi } from 'vitest';
import * as data from '../../../data/api.ts';
import { loadPopularSearches, recordSearch } from '../model/popular-searches.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

function home(value: unknown) {
  return vi.spyOn(data, 'api').mockResolvedValue(value);
}

describe('loadPopularSearches', () => {
  it('returns the first four terms', async () => {
    const popular_searches = ['א', 'ב', 'ג', 'ד', 'ה', 'ו'].map((term) => ({ term, count: 1 }));
    home({ popular_searches });
    expect(await loadPopularSearches()).toEqual(['א', 'ב', 'ג', 'ד']);
  });

  it('returns nothing when the list is empty or missing', async () => {
    home({ popular_searches: [] });
    expect(await loadPopularSearches()).toEqual([]);
    home({});
    expect(await loadPopularSearches()).toEqual([]);
  });

  it('returns nothing when the call rejects', async () => {
    vi.spyOn(data, 'api').mockRejectedValue(new Error('down'));
    expect(await loadPopularSearches()).toEqual([]);
  });
});

describe('recordSearch', () => {
  it('records the trimmed term once', () => {
    const spy = vi.spyOn(data, 'api').mockResolvedValue(null);
    recordSearch('  הנדסה ');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(
      { path: 'overview/search', body: { query: 'הנדסה' } },
      expect.anything(),
    );
  });

  it('skips an empty or blank term and ignores a failing call', () => {
    const spy = vi.spyOn(data, 'api').mockRejectedValue(new Error('down'));
    recordSearch('');
    recordSearch('   ');
    expect(spy).not.toHaveBeenCalled();
    expect(() => {
      recordSearch('x');
    }).not.toThrow();
  });
});
