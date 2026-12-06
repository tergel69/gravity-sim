import express from 'express';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { DEFAULT_PRESET, Simulation, isPreset, type SimulationConfig } from './physics/simulation.js';

const app = express();
const server = createServer(app);
const sim = new Simulation();
sim.loadPreset(DEFAULT_PRESET);
let preset = DEFAULT_PRESET as string;
let running = false;
let timer: NodeJS.Timeout | undefined;

function permittedOrigin(origin: string | undefined) {
  if (!origin) return true;
  if (origin === process.env.GRAVITY_ALLOWED_ORIGIN) return true;
  try {
    const url = new URL(origin);
    return (url.protocol === 'http:' || url.protocol === 'https:') &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 8192,
  verifyClient: ({ origin }: { origin?: string }) => permittedOrigin(origin),
});

app.disable('x-powered-by');
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (!permittedOrigin(origin)) { res.status(403).json({ error: 'Origin is not allowed' }); return; }
  if (origin) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.vary('Origin');
  }
  if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
  next();
});
app.use(express.json({ limit: '8kb' }));

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object');
  return value as Record<string, unknown>;
}

function number(value: unknown, min: number, max: number, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error('Number is outside the allowed range');
  }
  return value;
}

function updateConfig(input: Record<string, unknown>) {
  const config: SimulationConfig = { ...sim.config };
  if ('G' in input) config.G = number(input.G, 0.01, 100);
  if ('softening' in input) config.softening = number(input.softening, 0, 2);
  if ('dt' in input) config.dt = number(input.dt, 0.0001, 0.02);
  if ('trailLength' in input) config.trailLength = number(input.trailLength, 0, 360, true);
  if ('barnesHutTheta' in input) config.barnesHutTheta = number(input.barnesHutTheta, 0, 1);
  if ('speed' in input) config.speed = number(input.speed, 0.25, 3);
  if ('barnesHut' in input) {
    if (typeof input.barnesHut !== 'boolean') throw new Error('Barnes–Hut must be on or off');
    config.barnesHut = input.barnesHut;
  }
  sim.config = config;
  for (const body of sim.bodies) {
    if (body.trail.length > config.trailLength) body.trail.splice(0, body.trail.length - config.trailLength);
  }
}

function addBody(input: Record<string, unknown>) {
  return sim.addBody(
    number(input.mass, 0.001, 10000), number(input.x, -5000, 5000), number(input.y, -5000, 5000),
    number(input.vx, -100, 100), number(input.vy, -100, 100), number(input.radius, 0, 10),
  );
}

function pause() {
  running = false;
  if (timer) clearInterval(timer);
  timer = undefined;
}

function load(value: unknown) {
  if (!isPreset(value)) throw new Error('Unknown preset');
  pause();
  preset = value;
  sim.loadPreset(value);
}

function snapshot(type = 'state') {
  return { type, bodies: sim.getBodyData(), config: sim.config, time: sim.time, running, preset };
}

function send(ws: WebSocket, message: string) {
  if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 1024 * 1024) {
    ws.send(message, (error) => { if (error) ws.terminate(); });
  }
}

function publish() {
  if (!wss.clients.size) return;
  const message = JSON.stringify(snapshot());
  for (const ws of wss.clients) send(ws, message);
}

function start() {
  if (timer) return;
  running = true;
  timer = setInterval(() => {
    const ceiling = sim.bodies.length > 32 ? 32 : 180;
    sim.advance(Math.max(1, Math.min(ceiling, Math.round(sim.config.speed * 0.8 / 30 / sim.config.dt))));
    publish();
  }, 1000 / 30);
}

function respond(res: express.Response, action: () => object) {
  try { res.json({ success: true, ...action() }); }
  catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' }); }
}

app.get('/api/health', (_req, res) => { res.json({ status: 'ok', bodies: sim.bodies.length }); });
app.get('/api/sim/bodies', (_req, res) => { res.json(sim.getBodyData()); });
app.post('/api/sim/add', (req, res) => respond(res, () => { const id = addBody(record(req.body)); publish(); return { id }; }));
app.post('/api/sim/config', (req, res) => respond(res, () => { updateConfig(record(req.body)); publish(); return { config: sim.config }; }));
app.post('/api/sim/step', (req, res) => respond(res, () => {
  const steps = number(record(req.body ?? {}).steps ?? 1, 1, 120, true);
  sim.advance(steps);
  publish();
  return { bodies: sim.bodies.length };
}));
app.post('/api/sim/reset', (_req, res) => respond(res, () => { load('empty'); publish(); return {}; }));
app.post('/api/sim/:preset', (req, res) => respond(res, () => {
  load(req.params.preset);
  publish();
  return { preset, bodies: sim.bodies.length };
}));
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = typeof error === 'object' && error !== null && 'status' in error && error.status === 413 ? 413 : 400;
  res.status(status).json({ error: status === 413 ? 'Request exceeds the size limit' : 'Invalid JSON request' });
});

wss.on('connection', (ws) => {
  ws.on('error', () => ws.terminate());
  if (wss.clients.size > 12) { ws.close(1013, 'Too many clients'); return; }
  send(ws, JSON.stringify(snapshot('init')));
  ws.on('message', (raw, binary) => {
    try {
      if (binary) throw new Error('Expected JSON text');
      const message = record(JSON.parse(raw.toString()));
      switch (message.type) {
        case 'preset': load(message.preset); break;
        case 'addBody': addBody(message); break;
        case 'play': start(); break;
        case 'pause': pause(); break;
        case 'step': sim.advance(number(message.steps ?? 1, 1, 120, true)); break;
        case 'config': updateConfig(message); break;
        case 'reset': load('empty'); break;
        default: throw new Error('Unknown command');
      }
      publish();
    } catch (error) {
      send(ws, JSON.stringify({ type: 'error', message: error instanceof Error ? error.message : 'Invalid command' }));
    }
  });
  ws.on('close', () => { if (!wss.clients.size) pause(); });
});

const host = process.env.GRAVITY_HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3001);
server.listen(port, host, () => console.log(`Gravity Lab listening on http://${host}:${port}`));
