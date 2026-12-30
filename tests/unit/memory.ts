import type { Store } from '../../src/storage';

/** Storage that lasts for one test. */
export function memory() {
  const data = new Map<string, string>();
  const store: Store = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    key: (index) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  };
  return { data, open: () => store };
}
