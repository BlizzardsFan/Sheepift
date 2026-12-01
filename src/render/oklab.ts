// '#rrggbb' <-> OKLab, for mixing two colours so that the ones in between keep their strength
// (a straight line in rgb goes grey and dull halfway between two hues). Plain numbers, no three.

/** Lightness 0..1, a (green to red), b (blue to yellow). */
export type Lab = [number, number, number];

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const toSrgb = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** Linear rgb 0..1 of a '#rrggbb' colour. */
export function hexToLinear(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
}

/** '#rrggbb' of linear rgb, each channel kept within 0..1. */
export function linearToHex(rgb: readonly [number, number, number]): string {
  let out = '#';
  for (const v of rgb) {
    const level = Math.round(toSrgb(Math.min(1, Math.max(0, v))) * 255);
    out += level.toString(16).padStart(2, '0');
  }
  return out;
}

export function linearToLab([r, g, b]: readonly [number, number, number]): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function labToLinear([L, a, b]: Readonly<Lab>): [number, number, number] {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export const hexToLab = (hex: string): Lab => linearToLab(hexToLinear(hex));

const inGamut = (rgb: readonly number[]): boolean => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/**
 * '#rrggbb' of an OKLab colour. One that no screen can show keeps its lightness and hue and
 * loses colourfulness until it can be shown (clipping the channels would turn its hue).
 */
export function labToHex(lab: Readonly<Lab>): string {
  const L = Math.min(1, Math.max(0, lab[0]));
  let rgb = labToLinear([L, lab[1], lab[2]]);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 16; i++) {
      const k = (lo + hi) / 2;
      if (inGamut(labToLinear([L, lab[1] * k, lab[2] * k]))) lo = k;
      else hi = k;
    }
    rgb = labToLinear([L, lab[1] * lo, lab[2] * lo]);
  }
  return linearToHex(rgb);
}

export function mixLab(a: Readonly<Lab>, b: Readonly<Lab>, t: number): Lab {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** The colour `t` of the way from `a` to `b`, mixed in OKLab. */
export function mixHex(a: string, b: string, t: number): string {
  if (t <= 0) return a.toLowerCase();
  if (t >= 1) return b.toLowerCase();
  return labToHex(mixLab(hexToLab(a), hexToLab(b), t));
}
