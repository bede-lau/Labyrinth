import { useEffect, useRef } from 'react';
import { peakOffset } from './divertorTargets';
import type { Simulation } from '../heatfield/sim';
import { rampColor } from '../../design/sceneTheme';
import { plasmaMaterials } from '../../design/tokens';
import { rgbToHex } from '../heatfield/scene';
import { sweepRegimes } from '../heatfield/transfer';

/** Divertors taking less than this (MW) carry no plasma to judge (the power panel's threshold). */
const MIN_MW = 0.005;

const colours = Array.from({ length: 128 }, (_, i) => rgbToHex(rampColor(plasmaMaterials.temperature, i / 127)));

// Show the same poloidal load bins used by the 3D tiles, enlarged in a fixed
// frame. The cursor marks the highest deposition on this target at this step.
export function StrikeMonitor({ sim }: { sim: Simulation }) {
  const group = useRef<HTMLDivElement>(null);
  const { nTheta, nDiverters, dTheta, thetaD, params } = sim.model;
  const centre = Math.round(thetaD / dTheta);
  const span = Math.ceil((params.sweepAmplitude + 3 * params.sigmaTheta) / dTheta);
  const indices = Array.from({ length: 2 * span + 1 }, (_, i) => (centre - span + i + nTheta) % nTheta);
  useEffect(() => {
    const rows = group.current?.children;
    if (!rows) return;
    // The load whose steady surface temperature is the tile limit (bisection on the steady conduction solution).
    let lo = 0;
    let hi = 1;
    while (sim.model.steadySurface(hi) < params.tileLimit) hi *= 2;
    for (let it = 0; it < 50; it++) {
      const mid = (lo + hi) / 2;
      if (sim.model.steadySurface(mid) < params.tileLimit) lo = mid;
      else hi = mid;
    }
    const limit = (lo + hi) / 2;
    const samples = new Float64Array(indices.length);
    const render = () => {
      const loads = sim.stripLoads();
      const { regimes } = sweepRegimes(sim.model, sim.state.n, sim.coils, sim.f, sim.correction, MIN_MW);
      for (let k = 0; k < nDiverters; k++) {
        const row = rows[k]!;
        const bins = row.querySelectorAll<HTMLElement>('i');
        let peak = 0;
        indices.forEach((i, j) => {
          const q = loads[k * nTheta + i]!;
          samples[j] = q;
          bins[j]!.style.backgroundColor = colours[Math.round(127 * Math.max(0, Math.min(1, q / limit)))]!;
          if (q > loads[k * nTheta + indices[peak]!]!) peak = j;
        });
        row.querySelector('b')!.textContent = loads[k * nTheta + indices[peak]!]!.toFixed(1);
        row.querySelector<HTMLElement>('.geo-strike__cursor')!.style.left = (100 * (peak + peakOffset(samples, peak) + 0.5)) / indices.length + '%';
        row.setAttribute('data-coil', String(Boolean(sim.coils[k])));
        // Version 11 (D-052): detached (reduced closure) or near detachment (attached below tTargetMin); shown, not clamped.
        row.setAttribute('data-regime', regimes[k]!);
        row.querySelector<HTMLElement>('.geo-strike__detached')!.hidden = regimes[k] !== 'detached';
        row.querySelector<HTMLElement>('.geo-strike__outside')!.hidden = regimes[k] !== 'near';
      }
    };
    render();
    return sim.subscribe(render);
  }, [sim]);
  return (
    <figure className="geo-strike">
      <figcaption>
        Divertor heat footprint <span>Peak · MW/m² (model)</span>
      </figcaption>
      <div ref={group} className="geo-strike__targets">
        {Array.from({ length: nDiverters }, (_, k) => (
          <div key={k}>
            <span>D{k + 1}</span>
            <div className="geo-strike__bins" aria-hidden="true">
              {indices.map((i) => (
                <i key={i} />
              ))}
              <span className="geo-strike__cursor" />
            </div>
            <b />
            <small className="geo-strike__detached" hidden>
              Detached (reduced closure): plate held at {((1000 * params.ionisationCost) / params.sheathGamma).toFixed(1)} eV, ion flux rolled over
            </small>
            <small className="geo-strike__outside" hidden>
              Outside the attached model: attached below {(1000 * params.tTargetMin).toFixed(0)} eV, near detachment (momentum loss not modelled)
            </small>
          </div>
        ))}
      </div>
    </figure>
  );
}
