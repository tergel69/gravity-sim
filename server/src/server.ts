import express from 'express';
import { createServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { Simulation } from './physics/simulation';

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

app.use(express.json());

// ===== REST API =====

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', bodies: sim.bodies.length });
});

app.post('/api/sim/:preset', (req, res) => {
  const { preset } = req.params;
  loadPreset(preset);
  res.json({ success: true, preset, bodies: sim.bodies.length });
});

app.post('/api/sim/add', (req, res) => {
  const { mass, x, y, vx, vy, radius } = req.body;
  const id = sim.addBody(mass, x, y, vx, vy, radius);
  res.json({ success: true, id });
});

app.post('/api/sim/config', (req, res) => {
  const { G, softening, dt, trailLength, barnesHut, barnesHutTheta } = req.body;
  if (G !== undefined) sim.config.G = G;
  if (softening !== undefined) sim.config.softening = softening;
  if (dt !== undefined) sim.config.dt = dt;
  if (trailLength !== undefined) sim.config.trailLength = trailLength;
  if (barnesHut !== undefined) sim.config.barnesHut = barnesHut;
  if (barnesHutTheta !== undefined) sim.config.barnesHutTheta = barnesHutTheta;
  res.json({ success: true, config: sim.config });
});

app.post('/api/sim/step', (req, res) => {
  const steps = req.body.steps ?? 1;
  for (let i = 0; i < steps; i++) {
    sim.step();
  }
  res.json({ success: true, bodies: sim.bodies.length });
});

app.get('/api/sim/bodies', (_req, res) => {
  res.json(sim.getBodyData());
});

app.post('/api/sim/reset', (_req, res) => {
  sim.clear();
  res.json({ success: true });
});

// ===== WebSocket (Real-time streaming) =====

let running = false;
let animFrame: NodeJS.Timeout | null = null;
const sim = new Simulation();

wss.on('connection', (ws) => {
  console.log('Client connected');

  // Send initial state
  ws.send(JSON.stringify({
    type: 'init',
    bodies: sim.getBodyData(),
    config: sim.config,
  }));

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      handleMessage(ws, msg);
    } catch (e) {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

function handleMessage(ws: WebSocket, msg: any) {
  switch (msg.type) {
    case 'preset':
      loadPreset(msg.preset);
      broadcast({ type: 'state', bodies: sim.getBodyData(), config: sim.config });
      break;

    case 'addBody':
      sim.addBody(msg.mass, msg.x, msg.y, msg.vx, msg.vy, msg.radius);
      broadcast({ type: 'state', bodies: sim.getBodyData() });
      break;

    case 'play':
      running = true;
      startSimulationLoop();
      break;

    case 'pause':
      running = false;
      if (animFrame) {
        clearInterval(animFrame);
        animFrame = null;
      }
      break;

    case 'step':
      const steps = msg.steps ?? 1;
      for (let i = 0; i < steps; i++) {
        sim.step();
      }
      broadcast({ type: 'state', bodies: sim.getBodyData() });
      break;

    case 'config':
      if (msg.G !== undefined) sim.config.G = msg.G;
      if (msg.softening !== undefined) sim.config.softening = msg.softening;
      if (msg.dt !== undefined) sim.config.dt = msg.dt;
      if (msg.trailLength !== undefined) sim.config.trailLength = msg.trailLength;
      if (msg.barnesHut !== undefined) sim.config.barnesHut = msg.barnesHut;
      if (msg.barnesHutTheta !== undefined) sim.config.barnesHutTheta = msg.barnesHutTheta;
      broadcast({ type: 'config', config: sim.config });
      break;

    case 'reset':
      running = false;
      sim.clear();
      broadcast({ type: 'state', bodies: sim.getBodyData() });
      break;

    default:
      ws.send(JSON.stringify({ type: 'error', message: `Unknown message: ${msg.type}` }));
  }
}

function loadPreset(preset: string) {
  sim.clear();
  switch (preset) {
    case 'solar': sim.loadSolarSystem(); break;
    case 'binary': sim.loadBinaryStars(); break;
    case 'figure8': sim.loadFigure8(); break;
    case 'cluster': sim.loadRandomCluster(50); break;
    case 'galaxy': sim.loadGalaxyCollision(); break;
    default: sim.loadSolarSystem();
  }
}

function startSimulationLoop() {
  if (animFrame) return;

  const stepsPerFrame = 5;
  const interval = 1000 / 60; // 60 FPS

  animFrame = setInterval(() => {
    if (!running) return;

    for (let i = 0; i < stepsPerFrame; i++) {
      sim.step();
    }

    broadcast({
      type: 'state',
      bodies: sim.getBodyData(),
      fps: 60,
    });
  }, interval);
}

function broadcast(data: any) {
  const message = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

// ===== Start Server =====

const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`🚀 Gravity Sim server running on http://localhost:${PORT}`);
  console.log(`🔌 WebSocket endpoint: ws://localhost:${PORT}/ws`);
});
