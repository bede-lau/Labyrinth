// D-058: the view's heating choice beside Start the plasma. W7-X today (the default, the existing scenario), W7-X ECRH
// 3.6 MW (D-061: steady, the TM5h control-loop case) or Full heating (17 MW steady). A per-discharge choice: it can only be changed while the plasma is off, and changing it builds
// a new simulation from cold (GeometryView). Display scenario only: the artifact's P_heat and every other parameter stay
// as written.
import { useId } from 'react';
import { SegmentedControl, type SegmentedOption } from '../../design';
import { HEATING_SCENARIOS, HEATING_SCENARIO_IDS, type HeatingScenarioId } from './heatedEdge';

export function HeatingChoiceControl({ value, running, onChange }: { value: HeatingScenarioId; running: boolean; onChange: (next: HeatingScenarioId) => void }) {
  const noteId = useId();
  const options: SegmentedOption<HeatingScenarioId>[] = HEATING_SCENARIO_IDS.map((id) => ({
    value: id,
    label: HEATING_SCENARIOS[id].label,
    disabled: running,
  }));
  return (
    <div className="geo-heating-choice" data-testid="heating-choice" data-running={running}>
      <SegmentedControl label="Heating (model)" size="sm" options={options} value={value} onChange={onChange} describedBy={noteId} />
      <p className="geo-heating-choice__note" id={noteId} data-testid="heating-choice-note">
        {running
          ? <>Running: <b data-testid="heating-running">{HEATING_SCENARIOS[value].label}</b>. Chosen per discharge: power off to change it.</>
          : 'Chosen per discharge, before Start; changing it restarts the model from cold (the error-field correction is kept; the control loop switch resets to off; seeding resets to Off).'}
      </p>
    </div>
  );
}
