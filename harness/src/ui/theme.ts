import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'system' | 'dark' | 'light';
const listeners = new Set<() => void>();
const media = matchMedia('(prefers-color-scheme: light)');
let choice = (localStorage.getItem('theme') as ThemeChoice) ?? 'dark';

const current = () => (choice === 'system' ? (media.matches ? 'light' : 'dark') : choice);
const apply = () => {
  document.documentElement.dataset.theme = current();
  listeners.forEach((l) => l());
};
media.addEventListener('change', apply);
apply();

export const themeChoice = () => choice;
export function setTheme(next: ThemeChoice) {
  choice = next;
  localStorage.setItem('theme', next);
  apply();
}
export const useTheme = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), current);
