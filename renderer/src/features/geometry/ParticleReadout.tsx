import { useEffect, useState } from 'react';
import type { Simulation } from '../heatfield/sim';
import { sweepRegimes, type TargetRegime } from '../heatfield/transfer';
import { particleColours, type ParticleTracks } from './particleTracks';

/** Divertors taking less than this (MW) carry no plasma to judge (the power panel's threshold). */
const MIN_MW = 0.005;

/** `started` (W12): whether the plasma is on; before it, Follow has nothing to follow, so the buttons wait (with a tooltip). */
export function ParticleReadout({sim, tracks, followed, onFollow, started = true}: {sim: Simulation; tracks: ParticleTracks; followed: number | null; onFollow: (id: number | null) => void; started?: boolean}) {
  const [rows,setRows] = useState(() => tracks.read());
  const judge = (): TargetRegime[] => sweepRegimes(sim.model, sim.state.n, sim.coils, sim.f, sim.correction, MIN_MW).regimes;
  const [regimes, setRegimes] = useState(judge);
  useEffect(() => {
    const refresh = () => {
      setRows(tracks.read());
      const next = judge();
      setRegimes((old) => (old.length === next.length && old.every((v, k) => v === next[k]) ? old : next));
    };
    refresh();
    return sim.subscribe(refresh);
  }, [sim,tracks]);
  return <section className="particle-readout" aria-label="Plasma particle data">
    <h2>Plasma particles</h2>
    {(() => {
      const live = rows.filter((r) => r.slowdown > 0);
      if (!live.length) return <p className="particle-readout__note">Each tracer streams along its own magnetic field line round the torus (no plasma yet).</p>;
      const mean = (f: (r: (typeof live)[number]) => number) => live.reduce((a, r) => a + f(r), 0) / live.length;
      const speed = mean((r) => r.screenSpeed), cs = mean((r) => r.soundSpeed), slow = mean((r) => r.slowdown);
      return <p className="particle-readout__note" data-testid="particle-slowdown">
        Each tracer streams along its own magnetic field line on the last closed surface, round and round the torus: on a
        closed surface a field line never ends, so the particle never stops (model, equilibrium field lines). A thermal ion
        moves at about the sound speed, {(cs / 1000).toFixed(0)} km/s (the net flow on closed surfaces is much slower,
        ions stream both ways); here the tracers move about {speed.toFixed(1)} m/s, about
        {' '}{Math.round(slow / 1000).toLocaleString('en-GB')} thousand times slower, in one direction only. Heat reaches
        the divertors in the scrape-off layer just outside (the glowing dots). No gyration or drifts are drawn. "Peak flux"
        is the load on the divertor each tracer is passing.
      </p>;
    })()}
    <div className="particle-readout__scroll" tabIndex={0} role="region" aria-label="Plasma particles table"><table><thead><tr><th title="A marked particle drawn so you can follow its path round the ring">Tracer</th><th>Near</th><th title="The peak heat load (model) on the divertor the tracer is passing">Peak flux<br/>MW/m² (model)</th><th>|B| (T)</th><th title="Plasma temperature at the tracer (model), in kilo-electronvolts: 1 keV is about 11.6 million K">T (keV,<br/>model)</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <th scope="row"><button type="button" className="tracer-pick" aria-label={'Follow particle P'+row.id}
          title={started ? 'Follow particle P'+row.id+': highlight it and its divertor in the 3D view' : 'Start the plasma to follow a particle'}
          aria-pressed={followed === row.id} aria-disabled={!started || undefined}
          onClick={() => { if (started) onFollow(followed === row.id ? null : row.id); }}>
          <i style={{background: particleColours[row.id-1]}}/>P{row.id}
        </button></th>
        <td>{'D'+(row.from+1)}{regimes[row.from] === 'detached' && <small className="geo-detached" data-testid={'tracer-detached-'+row.id}> detached</small>}{regimes[row.from] === 'near' && <small className="geo-outside" data-testid={'tracer-near-'+row.id}> outside the attached model (near detachment)</small>}</td><td>{row.flux.toFixed(2)}</td>
        <td>{row.field.toFixed(2)}</td><td>{row.temperature.toFixed(3)}</td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}
