// H13 (D-065): the control panel's 3D streams are told to stand still exactly when the person prefers reduced motion.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import type { HeatSceneProps } from '../heatfield/HeatScene';
import { geometryFixture } from './fixture';
import { GeometryView } from './GeometryView';

const mounted = vi.hoisted(() => ({ still: undefined as (() => boolean) | undefined, labels: undefined as HeatSceneProps['plateReadings'] }));
vi.mock('./plasmaLayers', async (original) => ({
  ...(await original<object>()),
  mountPlasmaLayers: (...args: unknown[]) => { mounted.still = args[9] as () => boolean; return () => {}; },
}));
vi.mock('../heatfield/HeatScene', async (original) => ({
  ...(await original<object>()),
  HeatScene: ({ extend, plateReadings }: HeatSceneProps) => { mounted.labels = plateReadings; extend?.({} as never, {} as never); return null; },
}));
afterEach(() => vi.unstubAllGlobals());

test.each([true, false])('H13 prefers-reduced-motion %s reaches the drawing of the heat streams', async (reduce) => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }));
  const heat = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
  vi.stubGlobal('fetch', vi.fn(async (u: RequestInfo | URL) => new Response(String(u).includes('heatfield') ? heat : JSON.stringify(geometryFixture()), { status: 200 })));
  render(<GeometryView />);
  await screen.findByRole('switch', { name: 'Control loop' }, { timeout: 10_000 });
  expect(mounted.still!()).toBe(reduce);
  // D-066: the scene's labels are the divertor's number and its temperature, not the old "D5 ▲" style.
  const labels = mounted.labels!({} as never)!.map((r) => r!.text);
  expect(labels).toHaveLength(5);
  labels.forEach((words, k) => expect(words).toMatch(new RegExp(`^${k + 1} · \\d+\\s°C$`)));
});
