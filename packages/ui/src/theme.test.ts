import { beforeEach, expect, test, vi } from 'vitest';
import { getThemeChoice, setThemeChoice } from './theme';

const dataset: Record<string, string> = {};
const stored = new Map<string, string>();

beforeEach(() => {
  delete dataset.theme;
  stored.clear();
  vi.stubGlobal('document', { documentElement: { dataset } });
  vi.stubGlobal('localStorage', {
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});

test('follows the system until the person chooses', () => {
  expect(getThemeChoice()).toBe('system');
});

test.each(['light', 'dark'] as const)('applies and remembers %s', (choice) => {
  setThemeChoice(choice);

  expect(getThemeChoice()).toBe(choice);
  expect(stored.get('weave:theme')).toBe(choice);
});

test('going back to system forgets the choice', () => {
  setThemeChoice('dark');
  setThemeChoice('system');

  expect(getThemeChoice()).toBe('system');
  expect(stored.size).toBe(0);
});

test('treats an unknown stored value as system', () => {
  dataset.theme = 'sepia';

  expect(getThemeChoice()).toBe('system');
});
