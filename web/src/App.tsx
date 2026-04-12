import { useState, useEffect, useRef, useCallback } from 'react';
import SimulationCanvas from './components/SimulationCanvas';
import Controls from './components/Controls';

type Preset = 'solar' | 'binary' | 'figure8' | 'cluster' | 'galaxy';

interface BodyData {
  id: number;
  mass: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  trail: [number, number][];
}

interface SimSettings {
  speed: number;
  trailLength: number;
  softening: number;
  barnesHut: boolean;
  barnesHutTheta: number;
}

const WS_URL = 'ws://localhost:3001/ws';

function App() {
  const [bodies, setBodies] = useState<BodyData[]>([]);
  const [running, setRunning] = useState(false);
  const [preset, setPreset] = useState<Preset>('solar');
  const [settings, setSettings] = useState<SimSettings>({
    speed: 5,
    trailLength: 200,
    softening: 0.01,
    barnesHut: false,
    barnesHutTheta: 0.5,
  });
  const [bodyCount, setBodyCount] = useState(0);
  const [fps, setFps] = useState(0);
  const [connected, setConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const fpsCounterRef = useRef({ frames: 0, lastTime: Date.now() });

  // Connect to WebSocket
  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('✅ Connected to server');
      setConnected(true);
      
      // Auto-load solar system preset on connect
      send({ type: 'preset', preset: 'solar' });
    };

    ws.onclose = () => {
      console.log('❌ Disconnected from server');
      setConnected(false);
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);

      switch (msg.type) {
        case 'init':
        case 'state':
          setBodies(msg.bodies || []);
          setBodyCount(msg.bodies?.length || 0);
          
          if (msg.bodies && msg.bodies.length > 0) {
            console.log(`📡 Received ${msg.bodies.length} bodies, first body:`, msg.bodies[0]);
          }
          
          // FPS tracking
          fpsCounterRef.current.frames++;
          const now = Date.now();
          if (now - fpsCounterRef.current.lastTime >= 1000) {
            setFps(fpsCounterRef.current.frames);
            fpsCounterRef.current.frames = 0;
            fpsCounterRef.current.lastTime = now;
          }
          break;
      }
    };

    return () => {
      ws.close();
    };
  }, []);

  // Send message to server
  const send = useCallback((msg: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  // Load preset
  const loadPreset = useCallback((p: Preset) => {
    setPreset(p);
    send({ type: 'preset', preset: p });
  }, [send]);

  // Toggle play/pause
  const toggleRunning = useCallback(() => {
    if (running) {
      send({ type: 'pause' });
    } else {
      send({ type: 'play' });
    }
    setRunning(!running);
  }, [running, send]);

  // Reset
  const handleReset = useCallback(() => {
    setRunning(false);
    send({ type: 'reset' });
    setTimeout(() => loadPreset(preset), 100);
  }, [preset, send, loadPreset]);

  // Settings change
  const handleSettingChange = useCallback((key: keyof SimSettings, value: number | boolean) => {
    setSettings(prev => ({ ...prev, [key]: value }));
    send({ type: 'config', [key]: value });
  }, [send]);

  // Add body on canvas click
  const handleCanvasClick = useCallback((x: number, y: number) => {
    send({
      type: 'addBody',
      mass: 0.1,
      x, y,
      vx: 0, vy: 0,
      radius: 0.05,
    });
  }, [send]);

  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, position: 'relative' }}>
        <SimulationCanvas
          bodies={bodies}
          onCanvasClick={handleCanvasClick}
          fps={fps}
          bodyCount={bodyCount}
          connected={connected}
        />
      </div>
      <Controls
        running={running}
        preset={preset}
        settings={settings}
        onToggleRunning={toggleRunning}
        onReset={handleReset}
        onPresetChange={loadPreset}
        onSettingChange={handleSettingChange}
      />
    </div>
  );
}

export default App;
