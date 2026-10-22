/* Brand colour → the CSS colour tokens (light and dark mode), and the logo address. Shared by server and screens. */
import type { Settings } from './types';

const hex = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (c: number[]) => `#${c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
/** Mix a colour with another (t = 0 → a, 1 → b). */
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
const lum = (c: number[]) => { const l = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };

export const DEFAULT_COLOR = '#008b47';
export const DEFAULT_LOGO = '/sunfix-logo.png';
export const logoUrl = (s: Pick<Settings, 'logoVersion'>) => (s.logoVersion ? `/api/branding/logo?v=${s.logoVersion}` : DEFAULT_LOGO);

/** CSS that overrides the colour tokens in globals.css with the brand colour. */
export function themeCss(color: string) {
  const c = /^#[0-9a-f]{6}$/i.test(color) ? hex(color) : hex(DEFAULT_COLOR);
  if (toHex(c) === DEFAULT_COLOR) return ''; // the stylesheet already has the Sunfix colours
  const W = [255, 255, 255], K = [0, 0, 0];
  // Text on the colour: white unless the colour is very light.
  const on = lum(c) > 0.45 ? '#111e2a' : '#ffffff';
  // Dark mode needs a lighter version that still stands out on a dark background.
  const dark = lum(c) < 0.2 ? mix(c, W, 0.35) : c;
  return `:root{--primary:${toHex(c)};--primary-hover:${toHex(mix(c, K, 0.2))};--primary-soft:${toHex(mix(c, W, 0.92))};--on-primary:${on};--chart-1:${toHex(c)};--chart-2:${toHex(mix(c, W, 0.6))}}`
    + `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--primary:${toHex(dark)};--primary-hover:${toHex(mix(dark, W, 0.2))};--primary-soft:${toHex(mix(dark, K, 0.78))};--on-primary:${lum(dark) > 0.45 ? '#04140c' : '#ffffff'};--chart-1:${toHex(dark)};--chart-2:${toHex(mix(dark, K, 0.55))}}}`
    + `:root[data-theme="dark"]{--primary:${toHex(dark)};--primary-hover:${toHex(mix(dark, W, 0.2))};--primary-soft:${toHex(mix(dark, K, 0.78))};--on-primary:${lum(dark) > 0.45 ? '#04140c' : '#ffffff'};--chart-1:${toHex(dark)};--chart-2:${toHex(mix(dark, K, 0.55))}}`;
}
