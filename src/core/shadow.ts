/**
 * shadowCss — builds a CSS `boxShadow` string from the old React Native shadow values.
 *
 * The app used `shadowColor / shadowOffset / shadowOpacity / shadowRadius / elevation`. On Android,
 * `elevation` draws its own dark shadow under the view (it shows through translucent fills and stays
 * dark while a view fades in), so every shadow now uses `boxShadow`, which looks the same on Android,
 * iOS and web. Static shadows are written as plain strings; this helper is for dynamic ones
 * (theme colours, `isActive ? … : …`). The numbers mean exactly what they did before:
 * `shadowCss(color, opacity, offsetX, offsetY, blurRadius)`.
 *
 * Returns `undefined` (no shadow) when there is no colour or the opacity is 0.
 */
export function shadowCss(
  color: string | undefined | null = 'black',
  opacity: number | undefined | null = 1,
  x: number = 0,
  y: number = 0,
  blur: number = 0
): string | undefined {
  if (!color || color === 'transparent' || !opacity || opacity <= 0) return undefined;
  return `${x}px ${y}px ${blur}px ${withOpacity(color, opacity)}`;
}

/** Applies an opacity to a hex / rgb() / rgba() / black / white colour; other colours are returned as-is. */
export function withOpacity(color: string, opacity: number): string {
  const c = color.trim();
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return `rgba(${r},${g},${b},${round(a * opacity)})`;
  }
  const rgb = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (rgb) {
    const a = rgb[4] !== undefined ? parseFloat(rgb[4]) : 1;
    return `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${round(a * opacity)})`;
  }
  if (c === 'black') return `rgba(0,0,0,${round(opacity)})`;
  if (c === 'white') return `rgba(255,255,255,${round(opacity)})`;
  return c;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
