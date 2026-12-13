// Light and dark theme. The choice is kept in this browser; without one the system
// setting decides. index.html sets the theme before the first paint with the same key.
export const THEME_KEY = 'op2.theme';

const saved = () => {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
};
const system = () => (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

export const currentTheme = () => document.documentElement.dataset.theme || saved() || system();

export function applyTheme() {
  document.documentElement.dataset.theme = saved() || system();
}

export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch { /* storage may be blocked */ }
  document.documentElement.dataset.theme = next;
}

/** Follows the system setting while the user has not chosen a theme. */
export function watchTheme(onChange) {
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener('change', () => { applyTheme(); onChange?.(); });
}
