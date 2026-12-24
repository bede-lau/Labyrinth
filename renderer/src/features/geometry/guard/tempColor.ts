// The temperature colours of the thermometers and the 3D model's weak-spot tiles, for lay viewers: blue/teal when cool, yellow and orange approaching the 650 °C limit,
// red at and above it. Every stop is a token (a subset of plasmaMaterials.temperature, Turbo) that skips Turbo's greens,
// so no temperature reads as a reassuring green. Tiles and thermometer fills carry an outline (DESIGN §7: a fill ramp).
import { plasmaMaterials } from '../../../design';
import { hexToRgb, rgbToHex } from '../../../design/color';
import { TM5H_LIMIT_C } from '../middleTarget';

const T = plasmaMaterials.temperature;
/** [°C, colour]: blue → sky → teal, a short step (300–330 °C) to yellow, then amber → orange → red at the limit → dark red. */
export const TEMP_STOPS: readonly (readonly [number, string])[] = [
  [30, T[1]!],
  [180, T[3]!],
  [300, T[4]!],
  [330, T[10]!],
  [480, T[11]!],
  [560, T[12]!],
  [620, T[13]!],
  [TM5H_LIMIT_C - 1, T[14]!],
  [TM5H_LIMIT_C, T[15]!],
  [760, T[16]!],
];

export function tempColor(tempC: number): string {
  const s = TEMP_STOPS;
  if (!(tempC > s[0]![0])) return s[0]![1];
  for (let i = 1; i < s.length; i++) {
    const [t1, c1] = s[i]!;
    if (tempC <= t1) {
      const [t0, c0] = s[i - 1]!;
      const f = (tempC - t0) / (t1 - t0);
      const a = hexToRgb(c0), b = hexToRgb(c1);
      return rgbToHex([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
    }
  }
  return s[s.length - 1]![1];
}
