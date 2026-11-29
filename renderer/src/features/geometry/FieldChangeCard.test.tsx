import { act, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fiveTargetScenario, startupSimulation } from './heatedEdge';
import { FieldChangeCard, sampleFieldChange } from './FieldChangeCard';

test('graphs the applied field at the periodic seam and logs its signed sweep on simulation time', () => {
  const art = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
  const sim = startupSimulation(fiveTargetScenario(art));
  const view = render(<FieldChangeCard sim={sim} />);
  const table = within(screen.getByRole('table', {name: 'Field change log'}));
  expect(sampleFieldChange(sim).peaks).toEqual([]);
  expect(table.getAllByRole('row')).toHaveLength(2);
  act(() => {
    sim.setCoil(0, true);
    sim.advance(Math.round(0.5 / sim.model.params.dt));
  });
  // The drive is c·cos(2πft) on the model clock: the logged change is ε times it, signed, and has flipped 1.5 periods later.
  const P = sim.model.params;
  const a = sim.model.drive([1, 0, 0, 0], sim.absoluteTime)[0]!;
  const peak = sampleFieldChange(sim).peaks[0]!;
  expect(peak.angle).toBe(0);
  expect(peak.change).toBeCloseTo(P.epsilon * a, 8);
  expect(Math.abs(a)).toBeGreaterThan(0.9);
  const label = (sign: number) => `${sign > 0 ? '+' : '−'}${(100 * Math.abs(P.epsilon * a)).toFixed(3)} %`;
  expect(table.getByText(label(a))).toBeInTheDocument();
  act(() => sim.advance(Math.round(1.5 / P.sweepFrequency / P.dt))); // 1.5 periods: past the log's 0.18 s spacing
  expect(table.getByText(label(-a))).toBeInTheDocument();
  expect(table.getByText(`${(0.5 + 1.5 / P.sweepFrequency).toFixed(2)} s`)).toBeInTheDocument();
  view.unmount();
  expect(sim.listenerCount).toBe(0);
});
