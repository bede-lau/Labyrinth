// D-059 (task 01 G12): the TM5h section of the W7-X view. Idle before Start, waiting until heating reaches the edge, then
// each divertor's steady TM5h from the running simulation ("overheating" only when computed at or above 650 °C); the lever
// table (computed, equal to the pinned TM5H_LEVERS_C at whole °C) and the sentences, built from the computed values.
import { act, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../heatfield/types';
import { fiveTargetScenario, startupSimulation } from './heatedEdge';
import { CORRECTIONS, TM5H_LEVERS_C, TM5H_LIMIT_C, middleTargetLevers } from './middleTarget';
import { MiddleTargetStatus, leverWords, readTm5h, tm5hOverLimitWords, tm5hReadingWords } from './MiddleTargetStatus';

vi.setConfig({ testTimeout: 60_000 });

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);
const IDS = art.diverters.items.map((d) => d.id);
const text = (id: string) => screen.getByTestId(id).textContent!.replace(/\s+/g, ' ').trim();

test('G12 TM5h over-limit words ("would overheat if this power were sustained") only at or above 650 °C, hottest first; none below', () => {
  // D-060 (G13): the live words carry the state and the divertor ids only; the °C values are in the readings.
  expect(tm5hOverLimitWords([{ id: 'D1', tempC: 612 }, { id: 'D2', tempC: 1364.8 }])).toBe('D2 TM5h would overheat if this power were sustained, over its 650 °C limit');
  expect(tm5hOverLimitWords([{ id: 'D1', tempC: 650 }, { id: 'D2', tempC: 900 }, { id: 'D3', tempC: 700 }]))
    .toBe('D2, D3 and D1 TM5h would overheat if this power were sustained, over their 650 °C limit');
  expect(tm5hReadingWords([{ id: 'D1', tempC: 612 }, { id: 'D2', tempC: 1364.8 }])).toBe('D1 612 °C · D2 1365 °C');
  expect(tm5hOverLimitWords([{ id: 'D1', tempC: 649.9 }, { id: 'D2', tempC: 30 }])).toBe('');
});

test('G12 TM5h status: idle before Start; the lever table is computed and equals the pinned values, over-limit cells marked', () => {
  const sim = startupSimulation(art);
  render(<MiddleTargetStatus sim={sim} started={false} ids={IDS} art={art} scenario="today" />);
  const status = screen.getByTestId('tm5h-status');
  expect(status).toHaveAttribute('data-state', 'idle');
  expect(status).not.toHaveTextContent(/overheat|°C/);
  expect(screen.getByTestId('tm5h-state')).toHaveAttribute('role', 'status');
  expect(status).not.toHaveAttribute('role');
  const table = screen.getByRole('table', { name: /Hottest TM5h/ });
  expect(within(table).getByText(/^Hottest TM5h \(°C, steady\) at this scenario's 7\.7 MW mean, every coil off \(model layer\)/)).toBeInTheDocument();
  expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Error-field correction', 'No seeding (frad 0.3)', 'Seeding at the ceiling (frad 0.6)']);
  expect(within(table).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['None', 'Trim only', 'Full (trim + control)']);
  for (const c of CORRECTIONS) {
    TM5H_LEVERS_C.today[c].forEach((t, i) => {
      const cell = screen.getByTestId(`tm5h-${c}-${i === 0 ? 'base' : 'seeded'}`);
      expect(cell.textContent).toBe(t >= TM5H_LIMIT_C ? `${t} over 650 °C` : String(t));
      expect(cell).toHaveAttribute('data-over', String(t >= TM5H_LIMIT_C));
    });
  }
  expect(screen.getByTestId('tm5h-full-seeded').textContent).toBe('608');
});

test('G12 TM5h status: waiting at the cold start, then live steady values; "would overheat if sustained" exactly when a computed steady TM5h is at or above 650 °C', () => {
  const sim = startupSimulation(art);
  const view = render(<MiddleTargetStatus sim={sim} started ids={IDS} art={art} scenario="today" />);
  const status = screen.getByTestId('tm5h-status');
  expect(status).toHaveAttribute('data-state', 'waiting');
  expect(status).toHaveTextContent('no heating has reached the edge yet');
  expect(status).not.toHaveTextContent(/under the|overheat/);
  act(() => sim.setCorrection('none'));
  const dt = sim.model.params.dt;
  let sawOver = false, sawUnder = false;
  const check = () => {
    const rows = readTm5h(sim, IDS);
    const over = rows.some((r) => r.tempC >= TM5H_LIMIT_C);
    sawOver ||= over;
    sawUnder ||= !over;
    expect(status).toHaveAttribute('data-over-limit-steady', String(over));
    if (over) {
      expect(screen.getByTestId('tm5h-over-limit').textContent).toBe(tm5hOverLimitWords(rows));
      expect(screen.queryByTestId('tm5h-under')).toBeNull();
    } else {
      expect(screen.getByTestId('tm5h-under').textContent).toBe('steady values under the 650 °C limit');
      expect(status).not.toHaveTextContent(/overheat/);
    }
    // Only the state words are a live region; the changing readings are outside it.
    expect(screen.getByTestId('tm5h-state')).not.toContainElement(screen.getByTestId('tm5h-readings'));
    expect(screen.getByTestId('tm5h-readings').textContent).toBe(rows.map((r) => `${r.id} ${Math.round(r.tempC)} °C`).join(' · '));
    // G13 (D-060): the live region carries no °C value that changes (only the constant 650 °C limit) and no reading.
    expect(screen.getByTestId('tm5h-state').textContent!.replace('650 °C', '')).not.toMatch(/°C|\d{3}/);
    expect(screen.queryByTestId('tm5h-extrapolated')?.textContent ?? '').toBe(rows.some((r) => r.tempC > TM5H_LIMIT_C) ? ' (extrapolated above the rating)' : '');
    // "overheating" is never said of TM5h: only "would overheat if this power were sustained".
    expect(status).not.toHaveTextContent(/overheating/);
  };
  // Uncorrected, no seeding, at 10 s: D2's TM5h is far over the limit (about 1365 °C at the mean power).
  act(() => sim.advance(Math.round(10 / dt)));
  check();
  expect(screen.getByTestId('tm5h-over-limit').textContent).toMatch(/^D2[ ,].* TM5h would overheat if this power were sustained, over (its|their) 650 °C limit$/);
  // Full correction and seeding at the ceiling: near the limit (about 608 °C at the mean power, modulated ±12 %).
  act(() => { sim.setCorrection('full'); sim.setSeeding(sim.model.params.fRadMax); });
  for (let s = 0; s < 12; s++) {
    act(() => sim.advance(Math.round(0.5 / dt)));
    check();
  }
  expect(sawOver).toBe(true);
  expect(sawUnder).toBe(true);
  view.unmount();
  expect(sim.listenerCount).toBe(0);
});

test('G12 TM5h sentences at W7-X today: source, onset against Naujoks, what each lever does, and what the layer cannot show', () => {
  const sim = startupSimulation(art);
  render(<MiddleTargetStatus sim={sim} started={false} ids={IDS} art={art} scenario="today" />);
  expect(text('tm5h-source')).toBe(
    "TM5h is W7-X's middle target, a baffle-like plate with limited cooling: its capability is less than 1 MW/m², its limit 650 °C, and it is loaded to the limit in almost all plasma discharges (Naujoks et al., Contrib. Plasma Phys. 2026). Here it is a layer on the model: each divertor's TM5h is loaded as one of W7-X's 10 divertor units carrying that divertor's share of the model's convective power (after radiation). The load scales the EMC3-Lite result of Naujoks' Fig. 5 (3.0 MW/m² on TM5h, printed to whole MW/m², for a unit whose listed modules sum to 0.9976 MW) linearly with the unit's power. Fig. 5 is the standard configuration (EIM000+2520); this view's equilibrium is the high-mirror configuration (KJM), where Naujoks also finds TM5h loaded by the strike line's extension; the share is not recomputed for it. The temperature is steady: the 30 °C coolant plus 620 °C per MW/m² (the limit at the rated load). That conversion is a lower bound, since the capability is \"less than\" 1 MW/m². The other uncertainties pull both ways: the 3.0 MW/m² is read as 2.5–3.5 MW/m²; the EMC3-Lite parameter set was chosen because it is conservative (the figure may be high), while transport into the target-shadowed regions was higher than predicted and loads the start of TM5h more (it may be low). Above the rating the line is extrapolated: a temperature far above the limit says how far over the load is, not what the part would reach.");
  expect(text('tm5h-onset')).toBe(
    "In this layer the hottest TM5h reaches the rated load at a Pheat of 3.6 MW uncorrected, 3.5 MW with trim coils only and 4.7 MW with full correction (the mean unit at 4.8 MW), without seeding (frad 0.3). Naujoks reports components at their limits at about 4–5 MW of ECRH. The model's Pheat is the power crossing the last closed surface, not the ECRH power: a comparison, not a fit.");
  expect(text('tm5h-levers-text')).toBe(
    "At 7.7 MW: Full correction evens out the divertors and lowers the hottest TM5h from 1365 to 1042 °C, over the limit. Trim coils only move the hot spot from D2 to D4 and raise it slightly, to 1375 °C. Seeding at the ceiling (radiated fraction 0.6) alone gives 793 °C, over the limit. Full correction with seeding at the ceiling gives 608 °C, under 650 °C only within the input uncertainty (2.5–3.5 MW/m² gives 512–705 °C): it reaches the limit's neighbourhood, not a margin. Naujoks notes that above frad ≈ 0.6 radiation starts to creep into the confined region; 0.6 is the model's seeding ceiling (the model's f, not W7-X's bolometric radiated fraction).");
  expect(text('tm5h-levers-text')).not.toMatch(/prevent/i);
  expect(text('tm5h-source')).not.toMatch(/lower bound\)|T_5 is a lower bound/);
  expect(screen.getByTestId('middle-target')).not.toHaveTextContent(/overheating/);
  expect(text('tm5h-limits')).toBe(
    "What this layer cannot show: the AC sweep cannot move power off TM5h in this model, because TM5h depends only on each divertor's total convective power and the sweep moves the footprint without changing it (the artifact's share shift η is 0). The control loop acts on the 1200 °C tiles and does not watch TM5h. The model's target closure (detached at W7-X today's power) is not used: W7-X's TM5h overloads are attached-plasma results, so here TM5h follows the convective power, a stated mismatch. On W7-X TM5h stayed affected despite considerable efforts with the control coils, trim coils and ECCD; only heavy impurity seeding considerably reduced the convective loads (Naujoks et al. 2026).");
});

test('G12 under Full heating the levers sentence follows the computed values: every cell over the limit, the whole band over it', () => {
  const sim = startupSimulation(art, 'full');
  render(<MiddleTargetStatus sim={sim} started={false} ids={IDS} art={art} scenario="full" />);
  for (const c of CORRECTIONS) TM5H_LEVERS_C.full[c].forEach((t, i) => expect(screen.getByTestId(`tm5h-${c}-${i === 0 ? 'base' : 'seeded'}`).textContent).toBe(`${t} over 650 °C`));
  expect(text('tm5h-levers-text')).toBe(
    "At 17 MW: Full correction evens out the divertors and lowers the hottest TM5h from 2977 to 2264 °C, over the limit. Trim coils only move the hot spot from D2 to D4 and raise it slightly, to 3000 °C. Seeding at the ceiling (radiated fraction 0.6) alone gives 1714 °C, over the limit. Full correction with seeding at the ceiling gives 1307 °C, still over the limit across the input uncertainty (2.5–3.5 MW/m² gives 1094–1519 °C). Naujoks notes that above frad ≈ 0.6 radiation starts to creep into the confined region; 0.6 is the model's seeding ceiling (the model's f, not W7-X's bolometric radiated fraction).");
  expect(leverWords(middleTargetLevers(art, 'full'), IDS)).not.toMatch(/neighbourhood|prevent/i);
});

test('G13 TM5h aria: the role=status live region carries only state words and divertor ids; the °C readings sit outside it and the line reads naturally', () => {
  const sim = startupSimulation(art);
  render(<MiddleTargetStatus sim={sim} started ids={IDS} art={art} scenario="today" />);
  const dt = sim.model.params.dt;
  // Uncorrected at 10 s: over the limit.
  act(() => { sim.setCorrection('none'); sim.advance(Math.round(10 / dt)); });
  const live = screen.getByRole('status');
  expect(live).toBe(screen.getByTestId('tm5h-state'));
  expect(live).toHaveAttribute('aria-live', 'polite');
  const overIds = readTm5h(sim, IDS).filter((r) => r.tempC >= TM5H_LIMIT_C).sort((a, b) => b.tempC - a.tempC).map((r) => r.id);
  expect(overIds[0]).toBe('D2');
  const names = overIds.length === 1 ? overIds[0] : overIds.slice(0, -1).join(', ') + ' and ' + overIds.at(-1);
  expect(live.textContent).toBe(`${names} TM5h would overheat if this power were sustained, over ${overIds.length === 1 ? 'its' : 'their'} 650 °C limit`);
  expect(live).not.toContainElement(screen.getByTestId('tm5h-readings'));
  expect(text('tm5h-status')).toBe(`Middle tile TM5h: W7-X's weak spot, a separate, less-cooled tile than the main targets (model layer, steady values at the current power) · ${live.textContent}: ${screen.getByTestId('tm5h-readings').textContent} (extrapolated above the rating)`);
  // Full correction and seeding at the ceiling, at the cool phase of the heating cycle (14 s after the switch): under it.
  act(() => { sim.setCorrection('full'); sim.setSeeding(sim.model.params.fRadMax); sim.advance(Math.round(4 / dt)); });
  expect(Math.max(...readTm5h(sim, IDS).map((r) => r.tempC))).toBeLessThan(TM5H_LIMIT_C);
  expect(screen.getByRole('status').textContent).toBe('steady values under the 650 °C limit');
  expect(text('tm5h-status')).toMatch(/^Middle tile TM5h: W7-X's weak spot, a separate, less-cooled tile than the main targets \(model layer, steady values at the current power\) · steady values under the 650 °C limit: D1 \d+ °C · D2 \d+ °C · D3 \d+ °C · D4 \d+ °C · D5 \d+ °C$/);
});
