// The error-field correction of the W7-X Model view (MODEL.md version 10, D-051). W7-X's intrinsic n = 1 and n = 2
// error field shares the edge power unevenly between the divertors; the trim coils (n = 1) and an n = 2 pattern of the
// control coils cancel it (Gao et al., Nucl. Fusion 66 (2026) 076015). On W7-X it is a DC setting chosen per discharge,
// not part of the fast control loop: the loop forecasts with it and never changes it.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { SegmentedControl, formatNumber, type SegmentedOption } from '../../design';
import type { Simulation } from '../heatfield/sim';
import type { Correction } from '../heatfield/types';

/** Plain words for a correction setting (the read-outs). */
export const CORRECTION_WORDS: Record<Correction, string> = {
  full: 'Full (trim + control coils)',
  trim: 'Trim coils only',
  none: 'None (uncorrected)',
};

/** The simulation's correction, re-read on every change (the simulation is the only source of truth). */
export function useCorrection(sim: Simulation): Correction {
  const [correction, setCorrection] = useState<Correction>(sim.correction);
  useEffect(() => {
    const update = () => setCorrection(sim.correction);
    update();
    return sim.subscribe(update);
  }, [sim]);
  return correction;
}

/**
 * `locked` (D-061, W7-X ECRH scenario only): the control loop owns the control coils, so the choice is disabled and the
 * note says why; the control shows the correction in force.
 */
export function ErrorFieldControl({ sim, locked }: { sim: Simulation; locked?: ReactNode }) {
  const correction = useCorrection(sim);
  const noteId = useId();
  const { trimCurrent, controlCurrent, errorFieldB1, errorFieldB2 } = sim.model.params;
  const options: SegmentedOption<Correction>[] = [
    {
      value: 'full',
      label: `Full (trim coils ${formatNumber(trimCurrent, 0)} A + control coils ${formatNumber(controlCurrent, 0)} A)`,
      disabled: Boolean(locked),
    },
    { value: 'trim', label: 'Trim only', disabled: Boolean(locked) },
    { value: 'none', label: 'None', disabled: Boolean(locked) },
  ];
  return (
    <div className="geo-correction" data-testid="error-field-correction" data-locked={Boolean(locked)} aria-describedby={noteId}>
      <SegmentedControl label="Error-field correction (model)" size="sm" options={options} value={correction}
        onChange={(mode) => { if (!locked) sim.setCorrection(mode); }} />
      {locked ? <p className="geo-correction__note" id={noteId} data-testid="correction-locked-note">{locked}</p> : <p className="geo-correction__note" id={noteId}>
        <b>Error-field correction</b> <span className="geo-correction__model">(model)</span>: W7-X's magnets carry a small error field (n = 1 and
        n = 2, about {formatNumber(errorFieldB1 * 1e4, 1)}·10⁻⁴ and {formatNumber(errorFieldB2 * 1e4, 1)}·10⁻⁴ of the field) that makes some
        divertors take more power than others; extra coils cancel it. The experiments set the correction once per discharge (a steady, DC
        current); it is not part of the control loop. Here it can be switched while the model runs, for illustration.
      </p>}
    </div>
  );
}
