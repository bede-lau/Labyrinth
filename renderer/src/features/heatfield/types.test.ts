// @vitest-environment node
// H7: the structural check the artifact gate runs on artifacts/heatfield.json.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkHeatfield, type HeatfieldArtifact } from './types';

const ART = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
const broken = (edit: (a: HeatfieldArtifact) => void) => {
  const a = structuredClone(ART);
  edit(a);
  return checkHeatfield(a);
};

test('H7 the committed artifact passes the check: 9 surfaces on 48 × 72, 8 field lines, D1–D4, probes inside the grid', () => {
  expect(checkHeatfield(ART)).toBeNull();
  expect(ART.grid).toMatchObject({ nTheta: 48, nPhi: 72 });
  expect(ART.surfaces).toHaveLength(9);
  expect(ART.fieldLines).toHaveLength(8);
  expect(ART.diverters.items.map((d) => d.id)).toEqual(['D1', 'D2', 'D3', 'D4']);
});

test('H7 every broken shape is rejected with a message that names the problem', () => {
  expect(broken((a) => (a.grid.nTheta = 7))).toMatch(/grid.nTheta and grid.nPhi must be integers of at least 8/);
  expect(broken((a) => (a.grid.nPhi = 70))).toMatch(/grid.nPhi = 70 is not a multiple of 4/);
  expect(broken((a) => a.surfaces[8]!.B.pop())).toBe('surfaces[8].B has 3455 values, expected nTheta × nPhi = 48 × 72 = 3456');
  expect(broken((a) => a.surfaces[3]!.R.push(1))).toMatch(/^surfaces\[3\]\.R has 3457 values/);
  expect(broken((a) => (a.surfaces[2]!.Z[5] = Number.NaN))).toMatch(/surfaces\[2\]\.Z holds a value that is not a finite number/);
  expect(broken((a) => (a.surfaces[8]!.B[0] = 0))).toMatch(/surfaces\[8\]\.B holds a non-positive \|B\|/);
  expect(broken((a) => (a.surfaces = a.surfaces.slice(0, 1)))).toMatch(/at least the magnetic axis and the LCFS/);
  expect(broken((a) => (a.surfaces = a.surfaces.slice(0, 8)))).toMatch(/the last surface must be the LCFS/);
  expect(broken((a) => a.fieldLines[4]!.z.pop())).toBe('fieldLines[4].z has 180 values, expected 181 (as phi)');
  expect(broken((a) => (a.fieldLines = []))).toMatch(/fieldLines is empty/);
  expect(broken((a) => a.diverters.items.pop())).toBe('expected exactly four diverters D1–D4, found 3');
  expect(broken((a) => (a.diverters.items[1]!.id = 'D3'))).toMatch(/diverters must be D1, D2, D3, D4 in order, found D1,D3,D3,D4/);
  expect(broken((a) => (a.diverters.halfWidthTheta = 0))).toMatch(/halfWidthTheta/);
  expect(broken((a) => delete (a.model.parameters as Partial<typeof a.model.parameters>).kRef)).toBe(
    'model.parameters.kRef.value is missing or not finite',
  );
  expect(broken((a) => (a.model.parameters.tileCells.value = 6.5))).toBe(
    'model.parameters.tileCells.value must be a whole number of at least 2',
  );
  expect(broken((a) => (a.model.probes[2] = [48, 0]))).toBe('model.probes[2] = [48, 0] is outside the grid (i < 48, j < 72)');
  expect(broken((a) => (a.model.probes[0] = [0, -1]))).toMatch(/model.probes\[0\] = \[0, -1\] is outside the grid/);
  expect(broken((a) => a.model.golden.scenarios[1]!.checkpoints[0]!.probesT.pop())).toMatch(
    /golden scenario coils-D1-D3, step 250: probesT has 7 values, expected 8/,
  );
  expect(broken((a) => (a.model.golden.relativeTolerance = 0))).toMatch(/positive relativeTolerance/);
  // Version 9 (D-047): the radiated fraction's parameters, the checkpoints' fRad and a schedule's seeding.
  const radiation = /the radiated fraction needs 0 ≤ fRad ≤ fRadMax < 1 and tauRad > 0/;
  expect(broken((a) => (a.model.parameters.fRadMax.value = 0.2))).toMatch(radiation); // below fRad
  expect(broken((a) => (a.model.parameters.fRadMax.value = 1))).toMatch(radiation);
  expect(broken((a) => (a.model.parameters.tauRad.value = 0))).toMatch(radiation);
  expect(broken((a) => delete (a.model.parameters as Partial<typeof a.model.parameters>).tauRad)).toBe(
    'model.parameters.tauRad.value is missing or not finite',
  );
  expect(broken((a) => delete (a.model.golden.scenarios[3]!.checkpoints[1] as Partial<(typeof a.model.golden.scenarios)[0]['checkpoints'][0]>).fRad)).toBe(
    'golden scenario seeding-at-1s, step 1500: fRad must be a number in [0, 1]',
  );
  expect(broken((a) => (a.model.golden.scenarios[3]!.coilSchedule[1]!.seeding = 1.5))).toBe(
    'golden scenario seeding-at-1s, fromStep 1000: seeding must be a number in [0, 1]',
  );
});

test('H7 version 10 (D-051): the error-field parameters, the schedule correction and the share fixtures are checked', () => {
  expect(ART.model.version).toBeGreaterThanOrEqual(10);
  for (const name of ['errorFieldB1', 'shareKappa2', 'unitPhaseOffset', 'trimCurrent', 'controlCurrent', 'tTargetMin'] as const) {
    expect(broken((a) => delete (a.model.parameters as Partial<typeof a.model.parameters>)[name])).toBe(`model.parameters.${name}.value is missing or not finite`);
  }
  expect(broken((a) => (a.model.parameters.shareKappa1.value = -0.1))).toBe('model.parameters.shareKappa1 must not be negative (D-051)');
  expect(broken((a) => (a.model.parameters.errorFieldB2.value = -1e-5))).toBe('model.parameters.errorFieldB2 must not be negative (D-051)');
  expect(broken((a) => (a.model.parameters.shareKappa1.unit = '–'))).toMatch(/^model\.parameters\.shareKappa1\.unit must be "per <field>"/);
  expect(broken((a) => (a.model.parameters.tTargetMin.value = 0))).toBe('model.parameters.tTargetMin must be positive (D-051)');
  expect(broken((a) => ((a.model.golden.scenarios[4]!.coilSchedule[1] as { errorFieldCorrection?: string }).errorFieldCorrection = 'half'))).toBe(
    'golden scenario uncorrected-at-1s, fromStep 1000: errorFieldCorrection must be one of full, trim, none',
  );
  expect(broken((a) => delete (a.model as Partial<typeof a.model>).shareFixtures)).toBe('model.shareFixtures is missing or empty (D-051)');
  expect(broken((a) => delete (a.model.shareFixtures[0] as Partial<(typeof a.model.shareFixtures)[0]>).matches)).toBe(
    'model.shareFixtures entry rstd-trim-best needs id, claimed, computed, matches and source',
  );
});

test('H7 version 11 (D-052): the closure parameters, the checkpoints’ detached flags and the detachment fixtures are checked', () => {
  expect(ART.model.version).toBe(14);
  for (const name of ['ionisationCost', 'recombinationEnergy'] as const) {
    expect(broken((a) => delete (a.model.parameters as Partial<typeof a.model.parameters>)[name])).toBe(`model.parameters.${name}.value is missing or not finite`);
  }
  const closure = 'the target closure needs sheathGamma > 0 and 0 ≤ recombinationEnergy ≤ ionisationCost (D-052)';
  expect(broken((a) => (a.model.parameters.recombinationEnergy.value = 0.05))).toBe(closure);
  expect(broken((a) => (a.model.parameters.recombinationEnergy.value = -0.001))).toBe(closure);
  expect(broken((a) => (a.model.parameters.sheathGamma.value = 0))).toBe(closure);
  expect(broken((a) => a.model.golden.scenarios[3]!.checkpoints[1]!.detached!.pop())).toBe(
    'golden scenario seeding-at-1s, step 1500: detached needs four booleans (D-052)',
  );
  expect(broken((a) => delete (a.model as Partial<typeof a.model>).detachmentFixtures)).toBe('model.detachmentFixtures is missing or empty (D-052)');
  expect(broken((a) => (a.model.detachmentFixtures[0]!.printedDecimals = 1.5))).toMatch(/^model\.detachmentFixtures entry rollover-frad needs/);
  expect(broken((a) => ((a.model.detachmentFixtures[0] as { comparison: string }).comparison = 'roughly'))).toBe(
    'model.detachmentFixtures entry rollover-frad: comparison must be one of equal, atLeast, range, state',
  );
  expect(broken((a) => delete a.model.detachmentFixtures[3]!.claimedMax)).toBe(
    'model.detachmentFixtures entry ion-flux-drop-peak-to-09: claimedMax (≥ claimed) belongs to a "range" comparison only',
  );
  expect(broken((a) => (a.model.detachmentFixtures[1]!.claimedMax = 20))).toMatch(/peak-heat-flux-reduction-085: claimedMax/);
  expect(ART.model.golden.scenarios.every((sc) => sc.checkpoints.every((c) => c.detached?.length === 4))).toBe(true);
});

test('H7 version 12 (D-053): the fixture status, its reason, nullable computed and matches, and the categorical "state" comparison are checked', () => {
  expect(ART.model.version).toBe(14);
  const fx = ART.model.detachmentFixtures;
  // The four scan fixtures have no attached reference (every divertor is detached at f = 0), the anchor is a state.
  expect(fx.map((f) => [f.id, f.status, f.comparison])).toEqual([
    ['rollover-frad', 'notComputable', 'equal'],
    ['peak-heat-flux-reduction-085', 'notComputable', 'atLeast'],
    ['ion-flux-ratio-085', 'notComputable', 'equal'],
    ['ion-flux-drop-peak-to-09', 'notComputable', 'range'],
    ['anchor-attached', 'computed', 'state'],
  ]);
  expect(fx.slice(0, 4).every((f) => f.computed === null && f.matches === null && typeof f.reason === 'string')).toBe(true);
  expect(fx[4]).toMatchObject({ claimed: 'attached', computed: 'detached', matches: false });
  const id = (k: number) => fx[k]!.id;
  // status
  expect(broken((a) => ((a.model.detachmentFixtures[0] as { status: string }).status = 'maybe'))).toBe(
    `model.detachmentFixtures entry ${id(0)}: status must be one of computed, notComputable (D-053)`,
  );
  expect(broken((a) => delete (a.model.detachmentFixtures[4] as { status?: string }).status)).toMatch(/anchor-attached: status must be one of/);
  // notComputable: computed and matches null, with a reason
  const nc = `model.detachmentFixtures entry ${id(0)}: a notComputable fixture needs computed and matches null and a reason (D-053)`;
  expect(broken((a) => (a.model.detachmentFixtures[0]!.computed = 0.5))).toBe(nc);
  expect(broken((a) => (a.model.detachmentFixtures[0]!.matches = true))).toBe(nc);
  expect(broken((a) => delete a.model.detachmentFixtures[0]!.reason)).toBe(nc);
  expect(broken((a) => ((a.model.detachmentFixtures[0] as { reason: unknown }).reason = 3))).toMatch(/rollover-frad: reason must be a string/);
  // computed: a value and a boolean matches
  const cf = 'model.detachmentFixtures entry anchor-attached: a computed fixture needs a computed value and a boolean matches (D-053)';
  expect(broken((a) => (a.model.detachmentFixtures[4]!.computed = null))).toBe(cf);
  expect(broken((a) => (a.model.detachmentFixtures[4]!.matches = null))).toBe(cf);
  // state is categorical (strings); every other comparison numeric
  expect(broken((a) => (a.model.detachmentFixtures[4]!.claimed = 1))).toBe(
    'model.detachmentFixtures entry anchor-attached: claimed must be a string for a "state" comparison',
  );
  expect(broken((a) => (a.model.detachmentFixtures[4]!.computed = 0))).toBe(
    'model.detachmentFixtures entry anchor-attached: computed must be a string for a "state" comparison',
  );
  expect(broken((a) => (a.model.detachmentFixtures[2]!.claimed = 'attached'))).toBe(
    'model.detachmentFixtures entry ion-flux-ratio-085: claimed must be a finite number for a numeric comparison',
  );
  expect(broken((a) => {
    const f = a.model.detachmentFixtures[2]!;
    Object.assign(f, { status: 'computed', computed: 'detached', matches: false });
  })).toBe('model.detachmentFixtures entry ion-flux-ratio-085: computed must be a finite number for a numeric comparison');
  // A computed numeric fixture (the v11 shape plus status) still passes.
  expect(broken((a) => Object.assign(a.model.detachmentFixtures[2]!, { status: 'computed', computed: 0.43, matches: false }))).toBeNull();
});

test('H7 the gate holds the provenance kinds the contract pins: model output "model", geometry and |B| "derived" (RV-HF-B1)', () => {
  expect(ART.provenance.kind).toBe('model');
  expect(ART.geometryProvenance.kind).toBe('derived');
  // Model output labelled as data, or geometry labelled as model: both rejected, naming the field and the value.
  expect(broken((a) => (a.provenance.kind = 'derived'))).toBe('provenance.kind must be "model" (the illustrative model\'s output), found "derived"');
  expect(broken((a) => (a.provenance.kind = 'live'))).toMatch(/^provenance\.kind must be "model".*found "live"$/);
  expect(broken((a) => (a.geometryProvenance.kind = 'model'))).toBe('geometryProvenance.kind must be "derived" (VMEC geometry and |B|), found "model"');
  expect(broken((a) => (a.geometryProvenance.kind = 'prd-reported'))).toMatch(/^geometryProvenance\.kind must be "derived".*found "prd-reported"$/);
  // A missing kind is still named as missing.
  expect(broken((a) => delete (a.provenance as Partial<typeof a.provenance>).kind)).toBe('provenance or geometryProvenance is missing');
});

test('H7 version 14 (D-056, D-057): the 25 event parameters and model.event are checked; required.pass (computed) is pinned true', () => {
  expect(ART.model.version).toBe(14);
  for (const name of ['currentInf', 'strikeShift', 'coilShift', 'ratingEdge', 'qualificationEdge', 'coilCurrentMax', 'loopMargin', 'eventEndTau'] as const) {
    expect(broken((a) => delete (a.model.parameters as Partial<typeof a.model.parameters>)[name])).toBe(`model.parameters.${name}.value is missing or not finite`);
  }
  expect(broken((a) => delete (a.model as Partial<typeof a.model>).event)).toBe('model.event is missing (version 14, D-056)');
  expect(broken((a) => ((a.model.event.required as { pass: boolean }).pass = false))).toMatch(/^model\.event\.required needs .* pass true/);
  // D-057: the coils-off overload is reported, not required: either value is accepted, a missing flag is not.
  expect(checkHeatfield((() => { const a = JSON.parse(JSON.stringify(ART)); a.model.event.required.coilsOffOverRating = !a.model.event.required.coilsOffOverRating; return a; })())).toBeNull();
  expect(broken((a) => delete (a.model.event.required as Partial<typeof a.model.event.required>).coilsOffOverRating)).toMatch(/^model\.event\.required needs boolean coilsOffOverRating/);
  expect(broken((a) => a.model.event.corners.pop())).toMatch(/8 corners of the sourced band, found 7/);
  expect(broken((a) => a.model.event.midpoint.series.icc[0]!.pop())).toMatch(/series\.icc needs four series/);
  expect(broken((a) => (a.model.event.limitations = []))).toBe('model.event.limitations needs at least one {id, text}');
});
