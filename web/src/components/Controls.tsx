type Preset = 'solar' | 'binary' | 'figure8' | 'cluster' | 'galaxy';

interface SimSettings {
  speed: number;
  trailLength: number;
  softening: number;
  barnesHut: boolean;
  barnesHutTheta: number;
}

interface ControlsProps {
  running: boolean;
  preset: Preset;
  settings: SimSettings;
  onToggleRunning: () => void;
  onReset: () => void;
  onPresetChange: (preset: Preset) => void;
  onSettingChange: (key: keyof SimSettings, value: number | boolean) => void;
}

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'solar', label: '☀️ Solar System' },
  { value: 'binary', label: '⭐ Binary Stars' },
  { value: 'figure8', label: '∞ Figure-8' },
  { value: 'cluster', label: '🌌 Random Cluster' },
  { value: 'galaxy', label: '💫 Galaxy Collision' },
];

function Controls({
  running,
  preset,
  settings,
  onToggleRunning,
  onReset,
  onPresetChange,
  onSettingChange,
}: ControlsProps) {
  return (
    <div style={{
      height: '80px',
      background: 'linear-gradient(to bottom, #1a1a2e, #16213e)',
      borderTop: '1px solid #0f3460',
      display: 'flex',
      alignItems: 'center',
      padding: '0 20px',
      gap: '20px',
      fontSize: '14px',
    }}>
      {/* Play/Pause button */}
      <button
        onClick={onToggleRunning}
        style={{
          padding: '8px 16px',
          background: running ? '#e94560' : '#0f3460',
          border: 'none',
          borderRadius: '6px',
          color: '#fff',
          cursor: 'pointer',
          fontWeight: 'bold',
          minWidth: '80px',
        }}
      >
        {running ? '⏸ Pause' : '▶ Play'}
      </button>
      
      <button
        onClick={onReset}
        style={{
          padding: '8px 16px',
          background: '#0f3460',
          border: 'none',
          borderRadius: '6px',
          color: '#fff',
          cursor: 'pointer',
        }}
      >
        🔄 Reset
      </button>
      
      {/* Preset selector */}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={{ color: '#aaa' }}>Preset:</label>
        <select
          value={preset}
          onChange={(e) => onPresetChange(e.target.value as Preset)}
          style={{
            padding: '6px 12px',
            background: '#0f3460',
            border: '1px solid #533483',
            borderRadius: '4px',
            color: '#fff',
            cursor: 'pointer',
          }}
        >
          {PRESETS.map(p => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
      </div>
      
      {/* Speed slider */}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={{ color: '#aaa' }}>Speed:</label>
        <input
          type="range"
          min="1"
          max="10"
          value={settings.speed}
          onChange={(e) => onSettingChange('speed', parseInt(e.target.value))}
          style={{ width: '100px' }}
        />
        <span style={{ minWidth: '20px' }}>{settings.speed}</span>
      </div>
      
      {/* Softening slider */}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={{ color: '#aaa' }}>Softening:</label>
        <input
          type="range"
          min="0"
          max="100"
          value={settings.softening * 100}
          onChange={(e) => onSettingChange('softening', parseInt(e.target.value) / 100)}
          style={{ width: '100px' }}
        />
        <span style={{ minWidth: '30px' }}>{settings.softening.toFixed(2)}</span>
      </div>
      
      {/* Barnes-Hut toggle */}
      <button
        onClick={() => onSettingChange('barnesHut', !settings.barnesHut)}
        style={{
          padding: '6px 12px',
          background: settings.barnesHut ? '#533483' : '#0f3460',
          border: '1px solid #533483',
          borderRadius: '4px',
          color: '#fff',
          cursor: 'pointer',
        }}
      >
        Barnes-Hut {settings.barnesHut ? 'ON' : 'OFF'}
      </button>
      
      <div style={{ flex: 1 }} />
      
      <div style={{ color: '#aaa', fontSize: '12px' }}>
        Click canvas to add bodies • Drag to pan • Scroll to zoom
      </div>
    </div>
  );
}

export default Controls;
