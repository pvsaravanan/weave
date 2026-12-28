export type ThemeChoice = 'system' | 'light' | 'dark';

// The script in apps/web/index.html reads the same key, so that the first paint has the right theme.
const STORAGE_KEY = 'weave:theme';

export function getThemeChoice(): ThemeChoice {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

/** Applies the choice now and remembers it. "system" follows the computer's setting. */
export function setThemeChoice(choice: ThemeChoice): void {
  if (choice === 'system') {
    delete document.documentElement.dataset.theme;
    localStorage.removeItem(STORAGE_KEY);
  } else {
    document.documentElement.dataset.theme = choice;
    localStorage.setItem(STORAGE_KEY, choice);
  }
}
