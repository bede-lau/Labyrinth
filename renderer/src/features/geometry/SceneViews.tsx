// The 3D model's view buttons (D-066): "Heat" or "Field change" colours the plasma (exactly one is always on), and "More" opens
// the extra layers. While the field change shows, a small key says what its two colours mean.
import { useId, useState } from 'react';
import { SegmentedControl, plasmaMaterials } from '../../design';
import { showSurface, type Layers } from './plasmaLayers';

const EXTRA = [
  { id: 'particles', label: 'Particles' },
  { id: 'lines', label: 'Field lines' },
  { id: 'hardware', label: 'Hardware' },
] as const;

export function SceneViews({ layers, onChange }: { layers: Layers; onChange: (next: Layers) => void }) {
  const [more, setMore] = useState(false);
  const moreId = useId();
  return <div className="geo-views">
    <div className="geo-views__row">
      <SegmentedControl<'heat' | 'field'> label="Colour the plasma by" value={layers.field ? 'field' : 'heat'}
        options={[{ value: 'heat', label: 'Heat' }, { value: 'field', label: 'Field change' }]}
        onChange={(surface) => onChange(showSurface(layers, surface))} />
      <button type="button" className="hf-btn" aria-expanded={more} aria-controls={moreId} onClick={() => setMore(!more)}>
        More <span aria-hidden="true">{more ? '▴' : '▾'}</span>
      </button>
      {layers.field && <span className="geo-views__key" data-testid="field-scale">
        weaker <span className="geo-views__ramp" aria-hidden="true" style={{ background: `linear-gradient(to right, ${plasmaMaterials.fieldChange.join(', ')})` }} /> stronger · grey: no change
      </span>}
    </div>
    <div id={moreId} className="geo-views__row" role="group" aria-label="More layers" hidden={!more}>
      {EXTRA.map(({ id, label }) => <button type="button" key={id} className="hf-btn" aria-pressed={layers[id]}
        onClick={() => onChange({ ...layers, [id]: !layers[id] })}>{label}</button>)}
    </div>
    {layers.hardware && <p className="geo-views__note" data-testid="hardware-note">
      Simplified W7-X vessel and magnets.
    </p>}
  </div>;
}
