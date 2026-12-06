import { PRESETS, type Preset, type SimulationConfig } from '../../../server/src/physics/simulation.ts';

interface Props {
  preset: Preset;
  config: SimulationConfig;
  enabled: boolean;
  showReference: boolean;
  mass: number;
  onPreset: (preset: Preset) => void;
  onConfig: (values: Partial<SimulationConfig>) => void;
  onReference: (value: boolean) => void;
  onMass: (value: number) => void;
}

export default function Controls({ preset, config, enabled, showReference, mass, onPreset, onConfig, onReference, onMass }: Props) {
  return (
    <aside className="instrument" aria-label="Simulation controls">
      <section className="scenarios">
        <h2>Scenarios</h2>
        <div className="scenario-list">
          {(Object.keys(PRESETS) as Preset[]).map((key) => (
            <button key={key} type="button" disabled={!enabled} aria-pressed={preset === key} onClick={() => onPreset(key)}>
              <strong>{PRESETS[key].label}</strong>
              <small>{PRESETS[key].description}</small>
            </button>
          ))}
        </div>
      </section>
      <details className="physics-controls">
        <summary>Physics and display</summary>
        <div className="parameter-list">
          <label className="parameter">
            <span>Playback rate</span><output>{config.speed.toFixed(2)}×</output>
            <input aria-label="Playback rate" type="range" disabled={!enabled} min={0.25} max={3} step={0.25}
              value={config.speed} onChange={(event) => onConfig({ speed: Number(event.target.value) })} />
          </label>
          <label className="parameter">
            <span>Trail samples</span><output>{config.trailLength}</output>
            <input aria-label="Trail samples" type="range" disabled={!enabled} min={0} max={360} step={10}
              value={config.trailLength} onChange={(event) => onConfig({ trailLength: Number(event.target.value) })} />
          </label>
          <label className="parameter">
            <span>Force softening</span><output>{config.softening.toFixed(3)}</output>
            <input aria-label="Force softening" type="range" disabled={!enabled} min={0} max={0.25} step={0.005}
              value={config.softening} onChange={(event) => onConfig({ softening: Number(event.target.value) })} />
          </label>
          <label className="parameter">
            <span>Mass of new bodies</span><output>{mass.toFixed(1)}</output>
            <input aria-label="Mass of new bodies" type="range" disabled={!enabled} min={0.1} max={10} step={0.1}
              value={mass} onChange={(event) => onMass(Number(event.target.value))} />
          </label>
          <label className="check-row">
            <input type="checkbox" disabled={!enabled} checked={config.barnesHut} onChange={(event) => onConfig({ barnesHut: event.target.checked })} />
            Use Barnes–Hut above 32 bodies
          </label>
          {config.barnesHut && <label className="parameter">
            <span>Approximation tolerance</span><output>{config.barnesHutTheta.toFixed(2)}</output>
            <input aria-label="Approximation tolerance" type="range" disabled={!enabled} min={0} max={1} step={0.05}
              value={config.barnesHutTheta} onChange={(event) => onConfig({ barnesHutTheta: Number(event.target.value) })} />
          </label>}
          {preset === 'figure8' && <label className="check-row">
            <input type="checkbox" checked={showReference} onChange={(event) => onReference(event.target.checked)} />
            Show reference orbit
          </label>}
          <p>Velocity Verlet · fixed time step {config.dt.toFixed(4)}</p>
        </div>
      </details>
    </aside>
  );
}
