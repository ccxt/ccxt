/** A look the AI designed. Data only: named colors and a few fixed styles, never CSS, so it cannot hide or move anything. */
export interface Look {
  name: string;
  dark: boolean;
  colors: Record<(typeof COLORS)[number], string>;
  font: 'standard' | 'pixel' | 'mono';
  corners: 'round' | 'square';
  surface: 'flat' | 'blocks' | 'scanlines';
}
export const COLORS = ['back', 'bg', 'raised', 'line', 'text', 'muted', 'accent', 'onAccent', 'up', 'down'] as const;

const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16) / 255;
const luminance = (hex: string) => [1, 3, 5].map((at) => channel(hex, at)).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Prices, warnings and approvals must stay readable whatever the theme. Returns what is wrong, or nothing. */
export function lookProblems({ colors: c }: Look): string[] {
  const need: [(typeof COLORS)[number], (typeof COLORS)[number], number][] = [
    ['text', 'bg', 4.5], ['text', 'back', 4.5], ['text', 'raised', 4.5], ['muted', 'bg', 3.5], ['muted', 'back', 3.5], ['onAccent', 'accent', 4.5], ['accent', 'bg', 3], ['up', 'bg', 3], ['down', 'bg', 3], ['down', 'back', 3],
  ];
  const problems = need.filter(([a, b, min]) => contrast(c[a], c[b]) < min).map(([a, b, min]) => `${a} on ${b} has contrast ${contrast(c[a], c[b]).toFixed(1)}, needs ${min}`);
  const apart = Math.hypot(...[1, 3, 5].map((at) => channel(c.up, at) - channel(c.down, at)));
  if (apart < 0.4) problems.push('up and down are too similar to tell apart');
  return problems;
}
