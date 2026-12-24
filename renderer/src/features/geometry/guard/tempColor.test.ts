// @vitest-environment node
// The control panel's lay-reader temperature colours: cool reads blue/teal, warm reads yellow/orange (never green), red from 650 °C.
import { hexToRgb } from '../../../design/color';
import { plasmaMaterials } from '../../../design';
import { TM5H_LIMIT_C } from './guardSim';
import { TEMP_STOPS, tempColor } from './tempColor';

const rgb = (T: number) => hexToRgb(tempColor(T));

test('A7 every stop is a token colour (the Turbo temperature ramp, skipping its greens)', () => {
  const turbo = new Set<string>(plasmaMaterials.temperature);
  for (const [, c] of TEMP_STOPS) expect(turbo.has(c)).toBe(true);
  for (const i of [5, 6, 7, 8, 9]) expect(TEMP_STOPS.map(([, c]) => c)).not.toContain(plasmaMaterials.temperature[i]);
});

test('A7 cool is blue/teal, 330–649 °C is yellow to orange (red channel leads, never green), 650 °C and up is red', () => {
  for (const T of [30, 100, 200, 280]) {
    const [r, , b] = rgb(T);
    expect(b, `${T} °C`).toBeGreaterThan(r);
  }
  for (let T = 330; T < TM5H_LIMIT_C; T += 10) {
    const [r, g, b] = rgb(T);
    expect(r, `${T} °C`).toBeGreaterThan(g);
    expect(g, `${T} °C`).toBeGreaterThan(b);
  }
  // 400 °C (the owner's complaint: it read green) is yellow-amber now.
  const [r4, g4] = rgb(400);
  expect(r4).toBeGreaterThan(0.85);
  expect(g4).toBeLessThan(r4);
  expect(tempColor(TM5H_LIMIT_C)).toBe(plasmaMaterials.temperature[15]);
  for (const T of [650, 700, 741, 900]) {
    const [r, g] = rgb(T);
    expect(r).toBeGreaterThan(2 * g);
  }
  expect(tempColor(-10)).toBe(plasmaMaterials.temperature[1]);
});

test('A7 the painted stream colours stay well away from every tile colour and the coil colours, so a stream is never read as a temperature', () => {
  const far = (a: readonly number[], b: readonly number[]) => 255 * Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  for (const c of [plasmaMaterials.heatPaint, plasmaMaterials.heatPaintCore]) {
    for (let T = 30; T <= 800; T += 1) expect(far(hexToRgb(c), rgb(T)), `${c} against ${T} °C`).toBeGreaterThan(60);
    for (const coil of plasmaMaterials.fieldChange) expect(far(hexToRgb(c), hexToRgb(coil)), `${c} against ${coil}`).toBeGreaterThan(60);
  }
});
