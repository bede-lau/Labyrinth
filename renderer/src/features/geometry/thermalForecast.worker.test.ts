// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decideLoop, LoopController, type LoopOutcome } from '../heatfield/loopPolicy';
import type { HeatfieldArtifact } from '../heatfield/types';
import { fiveTargetScenario, heatedEdge, startupSimulation } from './heatedEdge';

// The worker is a thin message handler around decideLoop: drive its handler directly, as a Worker would.
test('the forecast worker answers a loop request with the decision a synchronous call makes', async () => {
  // Version 12 (D-053): the view's scenario never needs the coils, so a hot decision is asked of an explicitly illustrative
  // stress copy at 3x P_heat (as loopHeadless.test.ts).
  const raw = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
  raw.model.parameters.Pheat.value *= 3;
  const art: HeatfieldArtifact = fiveTargetScenario(raw);
  const posted: LoopOutcome[] = [];
  const scope = { onmessage: undefined as undefined | ((e: MessageEvent) => void), postMessage: (m: LoopOutcome) => posted.push(m) };
  (globalThis as unknown as { self: typeof scope }).self = scope;
  await import('./thermalForecast.worker');
  expect(scope.onmessage).toBeTypeOf('function');
  scope.onmessage!({ data: { art } } as MessageEvent);

  const sim = startupSimulation(art);
  sim.advance(6500);
  const request = new LoopController(sim, 0.25).request();
  scope.onmessage!({ data: { request } } as MessageEvent);
  expect(posted).toHaveLength(1);
  expect(posted[0]).toEqual(decideLoop(heatedEdge(art), request));
  expect(posted[0]!.coils).toEqual([1, 1, 1, 1, 1]);
}, 30_000); // two full forecasts (~5 s alone): slower than the default 5 s limit under a loaded machine

test('G11 the forecast worker follows the heating choice (D-058): posted {art, scenario: "full"} it decides with the 17 MW model, not today\'s', async () => {
  const saved = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
  const art: HeatfieldArtifact = fiveTargetScenario(saved);
  const posted: LoopOutcome[] = [];
  const scope = { onmessage: undefined as undefined | ((e: MessageEvent) => void), postMessage: (m: LoopOutcome) => posted.push(m) };
  (globalThis as unknown as { self: typeof scope }).self = scope;
  vi.resetModules();
  await import('./thermalForecast.worker');
  expect(scope.onmessage).toBeTypeOf('function');
  scope.onmessage!({ data: { art, scenario: 'full' } } as MessageEvent);
  // Uncorrected at 17 MW, just before D2 reaches the limit (it crosses at ≈ 3.7 s, scenarioRegime.test.ts).
  const sim = startupSimulation(art, 'full');
  sim.setCorrection('none');
  sim.advance(3300);
  const request = new LoopController(sim, 0.25).request();
  scope.onmessage!({ data: { request } } as MessageEvent);
  expect(posted).toHaveLength(1);
  const full = decideLoop(heatedEdge(art, 'full'), request);
  expect(posted[0]).toEqual(full);
  // The same request decided with today's model differs: the worker is not forecasting at 7.7 MW.
  const today = decideLoop(heatedEdge(art), request);
  expect(full).not.toEqual(today);
  expect(full.coils).toEqual([1, 1, 1, 1, 1]);
  expect(today.coils).toEqual([0, 0, 0, 0, 0]);
}, 60_000);
