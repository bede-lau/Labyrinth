// D-060: a manual seeding lever in the W7-X view, beside the error-field correction, so the TM5h levers (D-059) can be
// tried live. Off (target f_rad = fRad) or At the ceiling (fRadMax, D-047); it calls the simulation's setSeeding mid-run
// and f follows with the model's lag τ_rad. While the control loop is on, the loop owns seeding: the lever is disabled.
// The lever's value is read from the simulation (sim.seeding > fRad), never kept here, so it always shows the target in
// force, whoever commanded it.
import { useEffect, useId, useState } from 'react';
import { SegmentedControl, formatNumber, type SegmentedOption } from '../../design';
import type { Simulation } from '../heatfield/sim';

export type SeedingChoice = 'off' | 'ceiling';

/** The simulation's seeding target as the lever's choice, re-read on every change: above fRad is "ceiling". */
export function useSeedingChoice(sim: Simulation): SeedingChoice {
  const read = (): SeedingChoice => (sim.seeding > sim.model.params.fRad ? 'ceiling' : 'off');
  const [choice, setChoice] = useState<SeedingChoice>(read);
  useEffect(() => {
    const update = () => setChoice(sim.seeding > sim.model.params.fRad ? 'ceiling' : 'off');
    update();
    return sim.subscribe(update);
  }, [sim]);
  return choice;
}

export function SeedingControl({ sim, loopOn }: { sim: Simulation; loopOn: boolean }) {
  const choice = useSeedingChoice(sim);
  const noteId = useId();
  const { fRad, fRadMax, tauRad } = sim.model.params;
  const options: SegmentedOption<SeedingChoice>[] = [
    { value: 'off', label: 'Off', disabled: loopOn },
    {
      value: 'ceiling',
      label: <>At the ceiling (f<sub>rad</sub> {fRadMax})</>,
      ariaLabel: `At the ceiling (f_rad ${fRadMax})`,
      disabled: loopOn,
    },
  ];
  return (
    <div className="geo-correction geo-seeding" data-testid="seeding-control" data-loop={loopOn} data-choice={choice} aria-describedby={noteId}>
      <SegmentedControl label="Seeding (model)" size="sm" options={options} value={choice}
        onChange={(next) => { if (!loopOn) sim.setSeeding(next === 'ceiling' ? fRadMax : undefined); }} />
      <p className="geo-correction__note" id={noteId} data-testid="seeding-note">
        {loopOn
          ? <span data-testid="seeding-loop-note">The control loop sets seeding while it is on; switching the loop off returns seeding to Off.</span>
          : <>
            <b>Seeding</b> <span className="geo-correction__model">(model)</span>: gas puffed into the edge radiates part of the heat away before it
            reaches the targets. Off holds the target radiated fraction at the intrinsic f<sub>rad</sub> {fRad}; At the ceiling raises it to the
            model's ceiling {fRadMax}. It can be switched while the model runs: f follows its target with the model's lag τ<sub>rad</sub> ={' '}
            {formatNumber(tauRad, 2)} s (95 % of the step in 3τ<sub>rad</sub> ≈ {formatNumber(3 * tauRad, 1)} s), so TM5h's steady value falls
            over that time, not at once. Starting again (Power off or a new heating choice) resets it to Off.
          </>}
      </p>
    </div>
  );
}
