import { useSyncExternalStore } from 'react';
import type { Look } from '../shared/look';

export type ThemeChoice = 'system' | 'dark' | 'light';
const listeners = new Set<() => void>();
const media = matchMedia('(prefers-color-scheme: light)');
const root = document.documentElement;
let choice = (localStorage.getItem('theme') as ThemeChoice) ?? 'dark';
let look: Look | undefined;
let version = '';
let set: string[] = [];

const current = () => (look ? (look.dark ? 'dark' : 'light') : choice === 'system' ? (media.matches ? 'light' : 'dark') : choice);

/** A tile of 16 by 16 chunky pixels in slightly different shades of one color, drawn here so no image is needed. */
function tile(hex: string, spread: number, edge?: string) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const g = canvas.getContext('2d')!;
  let seed = parseInt(hex.slice(1), 16) || 7;
  const random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const shade = (color: string, by: number) => `rgb(${[1, 3, 5].map((at) => Math.round(Math.min(255, Math.max(0, parseInt(color.slice(at, at + 2), 16) * (1 + by))))).join()})`;
  for (let x = 0; x < 16; x++) {
    const fringe = edge ? 2 + Math.floor(random() * 3) : 0;
    for (let y = 0; y < 16; y++) {
      g.fillStyle = shade(edge && y < fringe ? edge : hex, (random() - 0.5) * spread * (edge && y < fringe ? 1.6 : 1));
      g.fillRect(x * 4, y * 4, 4, 4);
    }
  }
  return `url(${canvas.toDataURL()})`;
}

export const lookVars = (): Record<string, string> => (look ? Object.fromEntries(Object.entries(look.colors).map(([k, v]) => [`--${k === 'onAccent' ? 'on-accent' : k}`, v])) : {});

const apply = () => {
  set.forEach((name) => root.style.removeProperty(name));
  const vars = lookVars();
  if (look) {
    Object.assign(vars, { '--volume': look.colors.line, '--s1': look.colors.accent, '--s3': look.colors.up });
    if (look.surface === 'blocks') Object.assign(vars, { '--tile-back': tile(look.colors.back, 0.3), '--tile-raised': tile(look.colors.raised, 0.16), '--tile-edge': tile(look.colors.back, 0.3, look.colors.up) });
  }
  set = Object.keys(vars);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  Object.assign(root.dataset, { theme: current(), font: look?.font ?? 'standard', corners: look?.corners ?? 'round', surface: look?.surface ?? 'flat' });
  version = `${current()} ${JSON.stringify(look ?? '')}`;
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
export function setLook(next: Look | undefined) {
  if (JSON.stringify(next) === JSON.stringify(look)) return;
  look = next;
  // Charts measure text when they are drawn, so wait for the font.
  void document.fonts.load(`14px ${next?.font === 'pixel' ? "'Pixelify Sans'" : "'IBM Plex Sans'"}`).then(apply, apply);
}
/** Changes whenever any color does, so that charts drawn on a canvas can redraw. */
export const useTheme = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => version);
