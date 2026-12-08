import { useEffect, useState } from 'react';
import { FixtureCheck, Icon, formatNumber, type FixtureCheckData } from '../../design';
import { totalRadiatedFraction, type HeatModel } from '../heatfield/model';
import type { Simulation } from '../heatfield/sim';
import { largestFlows, powerTransfer, sweepRegimes, type PowerTransfer, type TargetRegime } from '../heatfield/transfer';
import type { Correction, DetachmentFixture, HeatfieldArtifact, ShareFixture } from '../heatfield/types';
import { CORRECTION_WORDS, ErrorFieldControl } from './ErrorFieldControl';

/** Flows smaller than this are not drawn or listed (MW): below the panel's printed precision. */
const MIN_MW = 0.005;
/** Diagram size (SVG user units). */
const SIZE = 220;
const C = SIZE / 2;
const RING = 78;

/** Where divertor k sits on the top-view ring: its toroidal angle φ_k, φ = 0 to the right, counter-clockwise. */
const at = (phi: number, r = RING): [number, number] => [C + r * Math.cos(phi), C - r * Math.sin(phi)];

/** An arc round the ring from φ_a to φ_b the short way, just inside the ring (where the plasma edge is). */
function arcPath(a: number, b: number): string {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const r = RING - 16;
  const [x0, y0] = at(a + 0.12 * Math.sign(d), r);
  const [x1, y1] = at(b - 0.12 * Math.sign(d), r);
  // SVG's y points down, so a counter-clockwise turn on screen is sweep flag 0.
  return `M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 ${d > 0 ? 0 : 1} ${x1.toFixed(1)},${y1.toFixed(1)}`;
}

const mw = (v: number) => v.toFixed(2);
const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(2);
const eV = (keV: number) => formatNumber(1000 * keV, 1);
/** A density in 10¹⁹ m⁻³ at 2 decimals. */
const density = (m3: number) => formatNumber(m3 / 1e19, 2);

/** Decimals that print `v` at two significant figures (0.27 → 2, 0.067 → 3): the fixtures' printed precision. */
export function twoSignificantDecimals(v: number): number {
  if (!(Math.abs(v) > 0)) return 2;
  return Math.max(0, 1 - Math.floor(Math.log10(Math.abs(v))));
}

/** Extra words for each fixture beyond the artifact's description (MODEL.md version 10, D-051). */
const FIXTURE_NOTES: Record<string, string> = {
  'rstd-trim-worst': 'b11 about doubled (the worst scanned trim phase) to 10⁻⁴, the edge of the linear range: one unit\'s weight clips at 0. κ is not tuned to hit the measurement.',
  'rstd-full': 'The model has no residual field after full correction, so it computes 0 where W7-X measured 0.067.',
  'rstd-trim-best': 'κ is not tuned to hit the measurement.',
};

/** model.shareFixtures as design-system fixture rows: the claim is Gao et al. 2026's, printed at 2 significant figures. */
export function shareFixtureRows(fixtures: readonly ShareFixture[]): FixtureCheckData[] {
  return fixtures.map((f) => ({
    id: f.id,
    label: f.description,
    claimed: f.claimed,
    computed: f.computed,
    printedDecimals: twoSignificantDecimals(f.claimed),
    matches: f.matches,
    note: [FIXTURE_NOTES[f.id], `Source: ${f.source}.`].filter(Boolean).join(' '),
  }));
}

/** Short names of the detachment fixtures (the artifact's descriptions are long; they go in the note). */
const DETACHMENT_LABELS: Record<string, string> = {
  'rollover-frad': 'Radiated fraction at which the total target particle flux rolls over',
  'peak-heat-flux-reduction-085': 'Peak heat flux at the model’s f 0.35 over that at 0.85',
  'ion-flux-ratio-085': 'Strike-point ion flux at the model’s f 0.85 over that at 0.35',
  'ion-flux-drop-peak-to-09': 'Total target particle flux at its roll-over over that at the model’s f 0.9',
  'anchor-attached': 'W7-X discharge 20180814.024 (P_div ≈ 4.5 MW): attached or detached',
};

/** The first author's surname of a source ("O. Schmitz, Y. Feng, …" → "Schmitz"). */
export function firstAuthor(source: string): string {
  return /^(?:[A-Z]\.\s?)+([^\s,]+)/.exec(source)?.[1] ?? 'published';
}

/** The claimed column's label for a detachment fixture: its first author and year ("Claimed (Schmitz et al. 2021)"). */
export function detachmentClaimLabel(f: DetachmentFixture): string {
  const year = /\((\d{4})\)/.exec(f.source)?.[1];
  return `Claimed (${firstAuthor(f.source)} et al.${year ? ' ' + year : ''})`;
}

/**
 * model.detachmentFixtures as fixture rows (a published claim): "equal" at the artifact's printedDecimals, "atLeast" as a
 * lower bound ("≥ 10"), "range" as claimed–claimedMax ("3–5"), "state" as two words ("attached" vs "detached", D-053).
 * The verdict is the artifact's `matches`, which follows the same comparison (FixtureCheck flags any disagreement
 * between them); a "notComputable" status (D-053: no attached reference) reads "Not computable" with its reason, never a
 * match, and a computed mismatch shows its stated cause.
 */
export function detachmentFixtureRows(fixtures: readonly DetachmentFixture[]): FixtureCheckData[] {
  return fixtures.map((f) => {
    const state = f.comparison === 'state';
    const num = (v: number | string | null) => (typeof v === 'number' ? v : null);
    return {
      id: f.id,
      label: DETACHMENT_LABELS[f.id] ?? f.description,
      claimed: state ? null : num(f.claimed),
      claimSource: 'published' as const,
      ...(state ? { claimedState: String(f.claimed), computedState: typeof f.computed === 'string' ? f.computed : null } : {}),
      ...(f.comparison === 'range' && f.claimedMax !== undefined ? { claimedRange: [num(f.claimed) ?? Number.NaN, f.claimedMax] as const } : {}),
      ...(f.comparison === 'atLeast' ? { claimedAtLeast: true } : {}),
      computed: state ? null : num(f.computed),
      printedDecimals: f.printedDecimals,
      matches: f.matches,
      status: f.status,
      ...(f.reason !== undefined ? { reason: f.reason } : {}),
      note: `${f.description[0]!.toUpperCase()}${f.description.slice(1)}. Source: ${f.source}.`,
    };
  });
}

/** Counts of the detachment fixtures: a not-computable fixture is neither a match nor a mismatch (D-053). */
export function detachmentFixtureCounts(fixtures: readonly DetachmentFixture[]) {
  const computed = fixtures.filter((f) => f.status !== 'notComputable');
  return {
    match: computed.filter((f) => f.matches === true).length,
    mismatch: computed.filter((f) => f.matches === false).length,
    computed: computed.length,
    notComputable: fixtures.length - computed.length,
  };
}

/** What the panel prints: the transfer, each divertor's target temperature, and its regime (version 11). */
interface Reading {
  t: PowerTransfer;
  Tt: Float64Array;
  /** The coldest target temperature over one sweep period (keV): "near detachment" is judged on it. */
  coldest: Float64Array;
  /** The upstream density the closure gives (m⁻³; the lowest over the sweep): below nSep when detached. */
  nUpOut: Float64Array;
  regimes: TargetRegime[];
  /** True while no heating has reached the edge: the numbers are the scenario's steady mean-power split. */
  preview: boolean;
  correction: Correction;
}

function read(sim: Simulation, idle?: HeatModel): Reading {
  const live = powerTransfer(sim.model, sim.state.n, sim.coils, sim.f, sim.correction);
  const total = live.shares.reduce((a, b) => a + b, 0);
  const preview = Boolean(idle) && !(total > MIN_MW);
  const model = preview ? idle! : sim.model;
  const n = preview ? 0 : sim.state.n;
  const t = preview ? powerTransfer(model, n, sim.coils, sim.f, sim.correction) : live;
  const edge = model.edge(n, sim.coils, sim.f, sim.correction);
  const Tt = Float64Array.from(edge.Tt);
  const { coldest, nUpOut, regimes } = sweepRegimes(model, n, sim.coils, sim.f, sim.correction, MIN_MW);
  return { t, Tt, coldest, nUpOut, regimes, preview, correction: sim.correction };
}

/** The printed numbers of a reading: re-render only when one of them changes. */
const printed = (r: Reading) =>
  [Array.from(r.t.shares, mw), Array.from(r.t.delta, mw), Array.from(r.Tt, eV), Array.from(r.nUpOut, density), r.regimes, r.preview, r.correction].join('|');

/**
 * Power shared between the divertors, live from the model (D-039; version 10, D-051): each divertor's power, its
 * change from the symmetric split (every coil off, the error field fully corrected) and who sends to whom. A top view of
 * the torus: arrows run round the plasma edge, which is where the power actually goes; heat never jumps from one plate
 * to another. With the error-field correction (the control at the top), the Rstd fixtures of Gao et al. 2026 as claimed
 * against computed. Before any heating reaches the edge it shows the scenario's steady split at its mean heating
 * (`idle`), labelled as such.
 */
export function PowerFlow({ sim, art, idle, idleHeating }: { sim: Simulation; art?: HeatfieldArtifact; idle?: HeatModel; idleHeating?: number }) {
  const model = sim.model;
  const n = model.nDiverters;
  const [r, setR] = useState<Reading>(() => read(sim, idle));
  useEffect(() => {
    let key = '';
    const update = () => {
      const next = read(sim, idle);
      const k = printed(next);
      if (k !== key) {
        key = k;
        setR(next);
      }
    };
    update();
    return sim.subscribe(update);
  }, [sim, idle]);
  const { t } = r;
  const flows = largestFlows(t, MIN_MW);
  const widest = flows.length ? flows[0]![2] : 1;
  const total = t.shares.reduce((a, b) => a + b, 0);
  const p = model.params;
  const detachedIds = r.regimes.flatMap((g, k) => (g === 'detached' ? [`D${k + 1}`] : []));
  const nearIds = r.regimes.flatMap((g, k) => (g === 'near' ? [`D${k + 1} (${eV(r.coldest[k]!)} eV)`] : []));
  const sources = art?.provenance.sources.filter((s) => /D-051/.test(s.label)) ?? [];
  const detachSources = art?.provenance.sources.filter((s) => /^(Feng|Schmitz|Jakubowski) et al\./.test(s.label)) ?? [];
  const detachRows = art ? detachmentFixtureRows(art.model.detachmentFixtures) : [];
  const detachCounts = art ? detachmentFixtureCounts(art.model.detachmentFixtures) : null;
  const anchor = art?.model.detachmentFixtures.find((f) => f.id === 'anchor-attached' && f.status === 'computed');
  return (
    <figure className="geo-flow" aria-labelledby="geo-flow-title" data-preview={r.preview} data-correction={r.correction}>
      <figcaption id="geo-flow-title">
        Power between divertors <span>model · MW</span>
      </figcaption>
      <ErrorFieldControl sim={sim} />
      {r.preview && (
        <p className="geo-flow__preview" data-testid="flow-preview">
          No heating has reached the edge yet: the split shown is the scenario's steady state at its mean heating
          {idleHeating !== undefined ? ` (${formatNumber(idleHeating, 1)} MW)` : ''}, with the coils and the correction as set (model).
          Start the reactor to see it live.
        </p>
      )}
      <div className="geo-flow__body">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="geo-flow__ring" role="img"
          aria-label={`Top view of the torus with divertors ${Array.from({ length: n }, (_, k) => 'D' + (k + 1)).join(', ')}. ` +
            (flows.length ? `Arrows round the plasma edge: ${flows.map(([a, b, v]) => `D${a + 1} to D${b + 1}, ${mw(v)} MW`).join('; ')}.` : 'No power is being moved between divertors.')}>
          <defs>
            <marker id="geo-flow-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 Z" className="geo-flow__head" />
            </marker>
          </defs>
          <circle cx={C} cy={C} r={RING - 16} className="geo-flow__edge" />
          {flows.map(([a, b, v]) => (
            <path key={a + '-' + b} d={arcPath(model.phiK[a]!, model.phiK[b]!)} className="geo-flow__arrow"
              style={{ strokeWidth: (1.5 + 5 * (v / widest)).toFixed(2) }} markerEnd="url(#geo-flow-head)" data-from={a} data-to={b} />
          ))}
          {Array.from({ length: n }, (_, k) => {
            const [x, y] = at(model.phiK[k]!);
            const d = t.delta[k]!;
            return (
              <g key={k} className="geo-flow__node" data-change={d < -MIN_MW ? 'loss' : d > MIN_MW ? 'gain' : 'none'} data-regime={r.regimes[k]}>
                <circle cx={x} cy={y} r={15} />
                <text x={x} y={y + 4} textAnchor="middle">D{k + 1}</text>
              </g>
            );
          })}
          <text x={C} y={C - 4} textAnchor="middle" className="geo-flow__centre">{mw(t.moved)} MW</text>
          <text x={C} y={C + 12} textAnchor="middle" className="geo-flow__centre geo-flow__centre--small">moved</text>
        </svg>
        <table className="geo-flow__table lab-num">
          <thead>
            <tr><th scope="col">Divertor</th><th scope="col">Power</th><th scope="col">Change</th><th scope="col">Target T<sub>t</sub> (eV)</th></tr>
          </thead>
          <tbody>
            {Array.from({ length: n }, (_, k) => (
              <tr key={k} data-testid={'flow-row-' + k} data-regime={r.regimes[k]}>
                <th scope="row">D{k + 1}</th>
                <td>{mw(t.shares[k]!)}</td>
                <td>{signed(t.delta[k]!)}</td>
                <td>
                  {eV(r.Tt[k]!)}
                  {r.regimes[k] === 'detached' && (
                    <span className="geo-detached" data-testid={'flow-detached-' + k}> detached (reduced closure) · n<sub>u,out</sub> {density(r.nUpOut[k]!)}·10¹⁹ m⁻³</span>
                  )}
                  {r.regimes[k] === 'near' && (
                    <span className="geo-outside" data-testid={'flow-near-' + k}> <Icon name="alert" size={12} /> outside the attached model: near detachment (momentum loss not modelled)</span>
                  )}
                </td>
              </tr>
            ))}
            <tr><th scope="row">Total</th><td>{mw(total)}</td><td>{signed(t.delta.reduce((a, b) => a + b, 0))}</td><td /></tr>
          </tbody>
        </table>
      </div>
      {detachedIds.length > 0 && (
        <p className="geo-flow__detached" role="note" data-testid="flow-detached-note">
          {detachedIds.join(', ')}: detached (reduced closure, model). The closure holds the plate temperature at E<sub>ion</sub>/γ ≈{' '}
          {formatNumber((1000 * p.ionisationCost) / p.sheathGamma, 1)} eV; it is not computed below that. The ion flux to the plate rolls over and
          falls, and the upstream density the closure gives, n<sub>u,out</sub>, drops below n<sub>u</sub> = {density(p.nSep)}·10¹⁹ m⁻³. The plate
          receives the sheath heat plus the recombination energy, {formatNumber((100 * (p.ionisationCost + p.recombinationEnergy)) / (2 * p.ionisationCost), 0)} % of
          the conducted load at the fold; the rest of the ionisation cost stays in the divertor volume. Stated mismatch: W7-X measured the upstream
          drop in temperature, with the separatrix density roughly constant (Schmitz et al. 2021); the closure puts it in the density.
        </p>
      )}
      {nearIds.length > 0 && (
        <p className="geo-flow__outside" role="note" data-testid="flow-near-note">
          <Icon name="alert" size={14} /> {nearIds.join(', ')}: attached, but below {formatNumber(1000 * p.tTargetMin, 0)} eV at the coldest point of the
          coil sweep (sampled at 8 phases): outside the attached model, near detachment. There the momentum (pressure) loss starts to matter, which
          the reduced closure leaves out; the numbers are shown as computed, not clamped. A detached divertor is not labelled so: it is on the
          detached closure.
        </p>
      )}
      <p className="geo-flow__note">
        Change is against the symmetric split: the same heating and radiated fraction with every coil off and the error field fully
        corrected (every divertor's weight 1). The control coils sweep with alternating current (W7-X: 600 A at 5 Hz): the strike line
        moves back and forth and spreads the heat over more of its plate, but on average the sweep moves no power to another divertor
        (η = 0 in MODEL.md, D-045). What does move power is W7-X's own error field and its correction ({CORRECTION_WORDS[r.correction].toLowerCase()} now):
        uncorrected, the field changes where the edge plasma deposits its power, so some divertors take more and others less. The power goes
        through the plasma edge, never from one plate to another; the arrows show where it is redistributed. This is a reduced law (a cosine in
        the toroidal angle, sized from one EMC3-Lite example of Gao et al. 2026), not a field-line calculation. The five targets stand for
        the five upper units of W7-X and sit on the model's grid planes at {model.phiK.map((p) => Math.round((180 * p) / Math.PI) + '°').join(', ')}.
      </p>
      {art && (
        <section className="geo-flow__fixtures" aria-labelledby="geo-flow-fixtures">
          <h3 id="geo-flow-fixtures">Error-field sharing against W7-X <span>claimed vs model</span></h3>
          <p className="geo-flow__note">
            Rstd = standard deviation over the mean of the five units' power (Gao et al., Nucl. Fusion 66 (2026) 076015, forward field,
            1.8 MW), claimed as measured there, computed by the model on five equally spaced units, compared at 2 significant figures.
            No measurement without correction exists in the forward field (the reference discharge was lost), so "None" has no fixture.
          </p>
          <div className="geo-flow__fixture-list" data-testid="share-fixtures">
            {shareFixtureRows(art.model.shareFixtures).map((f) => (
              <FixtureCheck key={f.id} fixture={f} claimedLabel="Claimed (Gao et al. 2026)" />
            ))}
          </div>
          <h3 id="geo-flow-detachment">Detachment against W7-X <span>claimed vs model</span></h3>
          <p className="geo-flow__note" data-testid="detachment-fixtures-note">
            {detachCounts && detachCounts.notComputable > 0 ? (
              <>
                With W7-X's measured wetted area (version 12, D-053) every divertor in this model is detached at normal power, and still
                detached at f = 0, i.e. at a total radiated fraction of about {formatNumber(totalRadiatedFraction(0, p), 2)}, below W7-X's 0.5 (W7-X stays
                attached up to f<sub>rad</sub> ≈ 0.5). The model's f leaves out the ionisation loss at the targets, which a bolometric f<sub>rad</sub>
                includes: the intrinsic f = {formatNumber(p.fRad, 2)} is a total of about {formatNumber(totalRadiatedFraction(p.fRad, p), 2)}. The scan claims need
                an attached reference, so they are not computable here (no ratio between two detached states is formed).
              </>
            ) : (
              <>The numbers below come from the model's steady scan with every coil off, compared with W7-X at each claim's printed precision.</>
            )}
            {anchor && anchor.matches === false && ` The anchor discharge 20180814.024, ${String(anchor.claimed)} on W7-X, is ${String(anchor.computed)} in the model: a stated mismatch.`}
            {' '}Claims as the papers state them; nothing is tuned to them.
            {detachCounts && ` ${detachCounts.match} of ${detachCounts.computed} computable ${detachCounts.computed === 1 ? 'fixture matches' : 'fixtures match'}; ${detachCounts.notComputable} not computable.`}
          </p>
          <div className="geo-flow__fixture-list" role="group" aria-labelledby="geo-flow-detachment" data-testid="detachment-fixtures">
            {art.model.detachmentFixtures.map((f, i) => (
              <FixtureCheck key={f.id} fixture={detachRows[i]!} claimedLabel={detachmentClaimLabel(f)} />
            ))}
          </div>
          <details className="geo-flow__sources">
            <summary>Sources and limitations</summary>
            <ul>
              <li>Gao et al. measured at 1.8 MW and low density; the same relative asymmetry at this scenario's power is an assumption, and a higher
                cross-field transport reduces it.</li>
              <li>The modulation per 10⁻⁴ of field (κ₁ {formatNumber(model.params.shareKappa1, 2)}, κ₂ {formatNumber(model.params.shareKappa2, 2)}) comes
                from one EMC3-Lite example and is taken as linear, valid up to about 10⁻⁴; the n = 2 phase is illustrative; the 15° unit offset is an inference.</li>
              <li>Five targets stand for one half (upper) of W7-X's ten units; the upper/lower drift asymmetry is not modelled.</li>
              <li>The correction is a per-discharge DC setting in the experiments; switching it live is for illustration, and it is not part of the
                control loop.</li>
              <li>Detachment is a reduced closure: the target power balance with the ionisation cost folds at T* = E<sub>ion</sub>/γ; past it
                T<sub>t</sub> is held there and the upstream density is the output. Momentum loss, volume recombination and the fall of the upstream
                temperature W7-X measured are not modelled.</li>
              <li data-testid="detachment-limitation">This simple closure detaches where W7-X stayed attached: the anchor discharge 20180814.024 (P<sub>div</sub> ≈ 4.5 MW)
                was attached (Jakubowski et al.) and is detached in the model. The likely cause is the cross-field transport and the long connection
                length in the islands (Feng et al. 2021), which a one-dimensional closure leaves out; no momentum-loss factor is added, because tuning
                one to the anchor would fit a fixture (D-053).</li>
              {[...sources, ...detachSources].map((s) => (
                <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </figure>
  );
}
