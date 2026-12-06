import { useEffect, useMemo, useRef, useState } from 'react';
import Controls from './components/Controls';
import SimulationCanvas from './components/SimulationCanvas';
import {
  DEFAULT_PRESET, FIGURE_EIGHT_PERIOD, MAX_BODIES, PRESETS, Simulation, isPreset, measure,
  type BodyData, type Preset, type SimulationConfig,
} from '../../server/src/physics/simulation.ts';

type Backend = 'browser' | 'node' | 'python';
type Connection = 'local' | 'connecting' | 'connected' | 'offline';
type Frame = { preset: Preset; bodies: BodyData[]; config: SimulationConfig; time: number; running: boolean };
type Command =
  | { type: 'play' | 'pause' }
  | { type: 'preset'; preset: Preset }
  | { type: 'step'; steps: number }
  | { type: 'config'; values: Partial<SimulationConfig> }
  | { type: 'addBody'; mass: number; x: number; y: number; vx: number; vy: number; radius: number };

const ENDPOINTS = {
  node: import.meta.env.VITE_GRAVITY_NODE_WS || 'ws://127.0.0.1:3001/ws',
  python: import.meta.env.VITE_GRAVITY_PYTHON_WS || 'ws://127.0.0.1:3002/ws',
};

function frameOf(sim: Simulation, preset: Preset, running: boolean): Frame {
  return { preset, running, bodies: sim.getBodyData(), config: { ...sim.config }, time: sim.time };
}

function referenceOrbit(): [number, number][] {
  const guide = new Simulation();
  guide.loadFigure8();
  const points: [number, number][] = [];
  const count = Math.round(FIGURE_EIGHT_PERIOD / guide.config.dt);
  for (let i = 0; i <= count; i++) {
    if (i % 48 === 0 || i === count) points.push([guide.bodies[0].x, guide.bodies[0].y]);
    if (i < count) guide.step(undefined, false);
  }
  return points;
}

function cameraFor(preset: Preset): { x: number; y: number; span: number } {
  return { x: 0, y: 0, span: PRESETS[preset].span };
}

export default function App() {
  const [local] = useState(() => {
    const simulation = new Simulation();
    simulation.loadPreset(DEFAULT_PRESET);
    return simulation;
  });
  const [frame, setFrame] = useState(() => frameOf(local, DEFAULT_PRESET, false));
  const [backend, setBackend] = useState<Backend>('browser');
  const [connection, setConnection] = useState<Connection>('local');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [camera, setCamera] = useState(() => cameraFor(DEFAULT_PRESET));
  const [showReference, setShowReference] = useState(true);
  const [launch, setLaunch] = useState(false);
  const [mass, setMass] = useState(1);
  const socket = useRef<WebSocket | null>(null);
  const localPreset = useRef<Preset>(DEFAULT_PRESET);
  const orbit = useMemo(referenceOrbit, []);
  const measurements = useMemo(() => measure(frame.bodies, frame.config), [frame.bodies, frame.config]);
  const enabled = backend === 'browser' || connection === 'connected';
  const stepsPerFrame = Math.max(1, Math.min(frame.bodies.length > 32 ? 32 : 180,
    Math.round(frame.config.speed * 0.8 / 30 / frame.config.dt)));

  useEffect(() => {
    if (backend === 'browser') return;
    let ws: WebSocket;
    try { ws = new WebSocket(ENDPOINTS[backend]); }
    catch {
      setConnection('offline');
      setError('The configured WebSocket address is invalid.');
      return;
    }
    socket.current = ws;
    let incomingPreset: Preset | undefined;
    ws.onmessage = (event) => {
      if (socket.current !== ws) return;
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'error') { setError(data.message); return; }
        if (!isPreset(data.preset) || !Array.isArray(data.bodies) || !data.config || typeof data.time !== 'number') return;
        setFrame(data);
        setConnection('connected');
        setError('');
        if (data.preset !== incomingPreset) setCamera(cameraFor(data.preset));
        incomingPreset = data.preset;
      } catch { setError('The backend sent an unreadable update.'); }
    };
    ws.onclose = () => {
      if (socket.current !== ws) return;
      setConnection('offline');
      setFrame((current) => ({ ...current, running: false }));
    };
    ws.onerror = () => {
      if (socket.current === ws) setConnection('offline');
    };
    return () => {
      socket.current = null;
      ws.close();
    };
  }, [backend, retry]);

  useEffect(() => {
    if (backend !== 'browser' || !frame.running) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      local.advance(stepsPerFrame);
      setFrame(frameOf(local, frame.preset, true));
    }, 1000 / 30);
    return () => window.clearInterval(timer);
  }, [backend, frame.preset, frame.running, local, stepsPerFrame]);

  function dispatch(command: Command) {
    setError('');
    if (backend !== 'browser') {
      if (socket.current?.readyState !== WebSocket.OPEN) return;
      socket.current.send(JSON.stringify(command.type === 'config' ? { type: 'config', ...command.values } : command));
      return;
    }

    let preset = frame.preset;
    let running = frame.running;
    try {
      switch (command.type) {
        case 'preset':
          local.loadPreset(command.preset);
          preset = command.preset;
          localPreset.current = command.preset;
          running = false;
          break;
        case 'play': running = true; break;
        case 'pause': running = false; break;
        case 'step': local.advance(command.steps); break;
        case 'config':
          Object.assign(local.config, command.values);
          for (const body of local.bodies) {
            if (body.trail.length > local.config.trailLength) body.trail.splice(0, body.trail.length - local.config.trailLength);
          }
          break;
        case 'addBody': local.addBody(command.mass, command.x, command.y, command.vx, command.vy, command.radius); break;
      }
      setFrame(frameOf(local, preset, running));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The operation failed.');
    }
  }

  function chooseEngine(value: Backend) {
    setBackend(value);
    setConnection(value === 'browser' ? 'local' : 'connecting');
    setError('');
    if (value === 'browser') {
      setFrame(frameOf(local, localPreset.current, false));
      setCamera(cameraFor(localPreset.current));
    }
  }

  function choosePreset(preset: Preset) {
    dispatch({ type: 'preset', preset });
    setCamera(cameraFor(preset));
  }

  function frameBodies() {
    if (frame.bodies.length === 0) { setCamera(cameraFor(frame.preset)); return; }
    if (frame.bodies.length === 1) {
      const body = frame.bodies[0];
      setCamera((view) => ({ ...view, x: body.x, y: body.y }));
      return;
    }
    const xs = frame.bodies.map(({ x }) => x);
    const ys = frame.bodies.map(({ y }) => y);
    const xmin = Math.min(...xs), xmax = Math.max(...xs);
    const ymin = Math.min(...ys), ymax = Math.max(...ys);
    setCamera({ x: (xmin + xmax) / 2, y: (ymin + ymax) / 2, span: Math.max(0.33, Math.max(xmax - xmin, ymax - ymin) * 1.45) });
  }

  const connectionName = { local: 'Local session', connecting: 'Connecting', connected: 'Connected', offline: 'Offline' }[connection];
  const solver = frame.config.barnesHut && frame.bodies.length > 32 ? 'Barnes–Hut' : 'Direct pairwise';

  return (
    <main className="lab">
      <header className="lab-header">
        <div className="wordmark"><span aria-hidden="true">∿</span>N-body workbench</div>
        <div className="engine">
          <label>Engine
            <select aria-label="Engine" value={backend} onChange={(event) => chooseEngine(event.target.value as Backend)}>
              <option value="browser">Browser</option><option value="node">Node.js</option><option value="python">Python</option>
            </select>
          </label>
          <span className="connection" data-state={connection}>{connectionName}</span>
        </div>
      </header>

      <div className="lab-intro">
        <div><h1>Gravity Lab</h1><p>Explore how bodies move under their mutual gravity.</p></div>
        <span className="solver">{solver}</span>
      </div>

      <div className="workbench">
        <section className="viewport" aria-label="Orbital simulation">
          <div className="toolbar">
            <div className="playback" role="group" aria-label="Playback">
              <button className="primary" type="button" disabled={!enabled} onClick={() => dispatch({ type: frame.running ? 'pause' : 'play' })}>
                <span aria-hidden="true">{frame.running ? 'Ⅱ' : '▶'}</span> {frame.running ? 'Pause' : 'Run'}
              </button>
              <button type="button" disabled={!enabled || frame.running} onClick={() => dispatch({ type: 'step', steps: 20 })}>Step</button>
              <button type="button" disabled={!enabled} onClick={() => choosePreset(frame.preset)}>Restart</button>
            </div>
            <div className="view-tools" role="group" aria-label="Field tools">
              <button type="button" disabled={!enabled} aria-pressed={launch} onClick={() => setLaunch(!launch)}>Place body</button>
              <button type="button" onClick={frameBodies}>Fit</button>
              <button type="button" aria-label="Zoom out" onClick={() => setCamera((view) => ({ ...view, span: Math.min(900, view.span * 1.25) }))}>−</button>
              <button type="button" aria-label="Zoom in" onClick={() => setCamera((view) => ({ ...view, span: Math.max(0.15, view.span / 1.25) }))}>+</button>
            </div>
          </div>
          {error && <p className="notice" role="alert">{error}</p>}
          {connection === 'offline' && (
            <div className="notice" role="status">
              <span>{backend === 'node' ? 'Start the Node.js backend on port 3001.' : 'Start the Python backend on port 3002.'}</span>
              <button type="button" onClick={() => { setConnection('connecting'); setRetry((value) => value + 1); }}>Reconnect</button>
            </div>
          )}
          <SimulationCanvas
            bodies={frame.bodies} guide={showReference && frame.preset === 'figure8' ? orbit : []}
            camera={camera} enabled={enabled} launchMode={launch} onCamera={setCamera} onFrame={frameBodies}
            onLaunch={(x, y, vx, vy) => {
              if (frame.bodies.length >= MAX_BODIES) { setError('The field is full.'); return; }
              const cap = (value: number) => Math.max(-100, Math.min(100, value));
              dispatch({ type: 'addBody', mass, x, y, vx: cap(vx), vy: cap(vy), radius: 0.025 * Math.cbrt(mass) });
            }}
          />
          <p className="field-help" id="field-help">
            {launch ? 'Drag from a point to set the launch direction and speed. Click to release at rest.' : 'Drag to pan and scroll to zoom. Arrow keys move the camera, and Home fits the bodies.'}
          </p>
          <dl className="readings">
            <div><dt>Time</dt><dd>{frame.time.toFixed(3)}</dd></div>
            <div><dt>Bodies</dt><dd>{frame.bodies.length}</dd></div>
            <div><dt>Total energy</dt><dd>{measurements.energy.toPrecision(5)}</dd></div>
            <div><dt>Momentum</dt><dd>{measurements.momentum.toPrecision(4)}</dd></div>
          </dl>
        </section>
        <Controls
          preset={frame.preset} config={frame.config} enabled={enabled} showReference={showReference} mass={mass}
          onPreset={choosePreset} onReference={setShowReference} onMass={setMass}
          onConfig={(values) => dispatch({ type: 'config', values })}
        />
      </div>

      {frame.preset === 'figure8' && (
        <p className="reference">The dotted path shows a reference orbit computed from the initial conditions published by Chenciner and Montgomery. <a href="https://perso.imcce.fr/alain-chenciner/huit.pdf" target="_blank" rel="noreferrer">Read the paper</a></p>
      )}
    </main>
  );
}
