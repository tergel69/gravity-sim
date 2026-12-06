export interface BodyData {
  id: number;
  mass: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  trail: [number, number][];
}

export interface Body extends BodyData {
  ax: number;
  ay: number;
  active: boolean;
}

export interface SimulationConfig {
  G: number;
  softening: number;
  dt: number;
  trailLength: number;
  barnesHut: boolean;
  barnesHutTheta: number;
  speed: number;
}

export const MAX_BODIES = 256;
export const DEFAULT_PRESET = 'figure8';
export const FIGURE_EIGHT_PERIOD = 6.325914;

export const PRESETS = {
  figure8: {
    label: 'Figure-eight',
    description: 'Three equal masses follow one closed path in sequence.',
    span: 3.3,
  },
  binary: {
    label: 'Circular binary',
    description: 'Two equal masses circle their shared center.',
    span: 3.3,
  },
  cluster: {
    label: 'Star cluster',
    description: 'A seeded cloud of bodies falls around a central mass.',
    span: 29,
  },
  galaxy: {
    label: 'Galaxy encounter',
    description: 'Two rotating disks approach in an idealized gravitational encounter.',
    span: 57,
  },
  empty: {
    label: 'Empty field',
    description: 'Place bodies and give them a starting velocity to build your own system.',
    span: 7,
  },
} as const;

export type Preset = keyof typeof PRESETS;

export function isPreset(value: unknown): value is Preset {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, value);
}

function defaults(): SimulationConfig {
  return { G: 1, dt: 0.001, softening: 0.01, trailLength: 220, barnesHut: false, barnesHutTheta: 0.5, speed: 1 };
}

interface QuadNode {
  x: number;
  y: number;
  side: number;
  mass: number;
  cx: number;
  cy: number;
  bodies: Body[];
  children: QuadNode[];
}

function makeNode(bodies: Body[], x: number, y: number, side: number, depth = 0): QuadNode {
  let mass = 0;
  let weightedX = 0;
  let weightedY = 0;
  for (const body of bodies) {
    mass += body.mass;
    weightedX += body.mass * body.x;
    weightedY += body.mass * body.y;
  }
  const node = { x, y, side, mass, cx: weightedX / mass, cy: weightedY / mass, bodies, children: [] as QuadNode[] };
  if (bodies.length <= 4 || depth >= 24) return node;

  const half = side / 2;
  const groups: Body[][] = [[], [], [], []];
  for (const b of bodies) {
    const quadrant = Number(b.x >= x + half) + 2 * Number(b.y >= y + half);
    groups[quadrant].push(b);
  }
  node.bodies = [];
  node.children = groups.flatMap((group, index) => group.length
    ? [makeNode(group, x + (index % 2) * half, y + Math.floor(index / 2) * half, half, depth + 1)]
    : []);
  return node;
}

function softenedFactor(distanceSquared: number, G: number) {
  return distanceSquared > 0 ? G / (distanceSquared * Math.sqrt(distanceSquared)) : 0;
}

function treeAcceleration(node: QuadNode, body: Body, G: number, softeningSquared: number, theta: number) {
  if (node.children.length === 0) {
    for (const other of node.bodies) {
      if (body === other) continue;
      const dx = other.x - body.x;
      const dy = other.y - body.y;
      const factor = softenedFactor(dx * dx + dy * dy + softeningSquared, G) * other.mass;
      body.ax += dx * factor;
      body.ay += dy * factor;
    }
    return;
  }

  const dx = node.cx - body.x;
  const dy = node.cy - body.y;
  const distance = Math.hypot(dx, dy);
  const contains = body.x >= node.x && body.x <= node.x + node.side && body.y >= node.y && body.y <= node.y + node.side;
  if (!contains && distance > 0 && node.side / distance < theta) {
    const factor = softenedFactor(distance * distance + softeningSquared, G) * node.mass;
    body.ax += dx * factor;
    body.ay += dy * factor;
    return;
  }
  for (const child of node.children) treeAcceleration(child, body, G, softeningSquared, theta);
}

export class Simulation {
  bodies: Body[] = [];
  config = defaults();
  time = 0;
  private nextId = 0;
  private checkInitialOverlaps = false;

  clear() {
    this.bodies = [];
    this.nextId = 0;
    this.time = 0;
    this.checkInitialOverlaps = false;
  }

  addBody(mass: number, x: number, y: number, vx: number, vy: number, radius: number): number {
    if (![mass, x, y, vx, vy, radius].every(Number.isFinite) || mass <= 0 || radius < 0) throw new Error('Invalid body');
    if (this.bodies.length >= MAX_BODIES) throw new Error('The field is full');
    const id = this.nextId++;
    this.bodies.push({ id, mass, x, y, vx, vy, ax: 0, ay: 0, radius, active: true, trail: [[x, y]] });
    this.checkInitialOverlaps = true;
    return id;
  }

  removeBody(id: number) {
    this.bodies = this.bodies.filter((body) => body.id !== id);
  }

  computeForces() {
    if (this.config.barnesHut && this.bodies.length > 32) this.computeForcesBarnesHut();
    else this.computeForcesDirect();
  }

  computeForcesDirect() {
    const { G, softening } = this.config;
    for (const body of this.bodies) { body.ax = 0; body.ay = 0; }
    for (let i = 0; i < this.bodies.length; i++) {
      const a = this.bodies[i];
      for (let j = i + 1; j < this.bodies.length; j++) {
        const b = this.bodies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const factor = softenedFactor(dx * dx + dy * dy + softening * softening, G);
        a.ax += dx * factor * b.mass;
        a.ay += dy * factor * b.mass;
        b.ax -= dx * factor * a.mass;
        b.ay -= dy * factor * a.mass;
      }
    }
  }

  computeForcesBarnesHut() {
    if (this.bodies.length === 0) return;
    const xs = this.bodies.map(({ x }) => x);
    const ys = this.bodies.map(({ y }) => y);
    const x = Math.min(...xs) - 0.001;
    const y = Math.min(...ys) - 0.001;
    const side = Math.max(Math.max(...xs) - x, Math.max(...ys) - y) + 0.001;
    const tree = makeNode(this.bodies, x, y, side);
    for (const body of this.bodies) {
      body.ax = 0;
      body.ay = 0;
      treeAcceleration(tree, body, this.config.G, this.config.softening ** 2, this.config.barnesHutTheta);
    }
  }

  integrate(dt: number) {
    const oldAccelerations = this.bodies.map((body) => {
      body.x += body.vx * dt + 0.5 * body.ax * dt * dt;
      body.y += body.vy * dt + 0.5 * body.ay * dt * dt;
      return [body.ax, body.ay] as const;
    });
    this.computeForces();
    this.bodies.forEach((body, i) => {
      body.vx += 0.5 * (oldAccelerations[i][0] + body.ax) * dt;
      body.vy += 0.5 * (oldAccelerations[i][1] + body.ay) * dt;
    });
  }

  handleCollisions() {
    let merged = false;
    for (let i = 0; i < this.bodies.length; i++) {
      const a = this.bodies[i];
      let j = i + 1;
      while (j < this.bodies.length) {
        const b = this.bodies[j];
        const radius = a.radius + b.radius;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (dx * dx + dy * dy >= radius * radius) {
          j++;
          continue;
        }
        const total = a.mass + b.mass;
        a.vx = (a.vx * a.mass + b.vx * b.mass) / total;
        a.vy = (a.vy * a.mass + b.vy * b.mass) / total;
        a.x = (a.x * a.mass + b.x * b.mass) / total;
        a.y = (a.y * a.mass + b.y * b.mass) / total;
        a.mass = total;
        a.radius = Math.cbrt(a.radius ** 3 + b.radius ** 3);
        this.bodies.splice(j, 1);
        merged = true;
      }
    }
    return merged;
  }

  step(dt = this.config.dt, recordTrail = true) {
    if (this.checkInitialOverlaps) this.handleCollisions();
    this.computeForces();
    this.integrate(dt);
    this.checkInitialOverlaps = this.handleCollisions();
    this.time += dt;
    if (recordTrail) this.updateTrails();
  }

  advance(steps: number) {
    for (let i = 0; i < steps; i++) this.step(undefined, i === steps - 1);
  }

  updateTrails() {
    for (const body of this.bodies) {
      if (this.config.trailLength > 0) body.trail.push([body.x, body.y]);
      const excess = body.trail.length - this.config.trailLength;
      if (excess > 0) body.trail.splice(0, excess);
    }
  }

  getBodyData(): BodyData[] {
    return this.bodies.map(({ id, mass, x, y, vx, vy, radius, trail }) => ({
      id, mass, x, y, vx, vy, radius, trail: [...trail],
    }));
  }

  loadPreset(preset: Preset) {
    const speed = this.config.speed;
    const trailLength = this.config.trailLength;
    this.clear();
    this.config = { ...defaults(), speed, trailLength };
    switch (preset) {
      case 'figure8': this.loadFigure8(); break;
      case 'binary': this.loadBinaryStars(); break;
      case 'cluster': this.loadRandomCluster(); break;
      case 'galaxy': this.loadGalaxyCollision(); break;
    }
  }

  loadFigure8() {
    this.clear();
    Object.assign(this.config, { G: 1, softening: 0, dt: 0.0005, barnesHut: false });
    const vx = 0.466203685;
    const vy = 0.43236573;
    this.addBody(1, 0.97000436, -0.24308753, vx, vy, 0.025);
    this.addBody(1, -0.97000436, 0.24308753, vx, vy, 0.025);
    this.addBody(1, 0, 0, -2 * vx, -2 * vy, 0.025);
  }

  loadBinaryStars() {
    this.clear();
    Object.assign(this.config, { G: 1, softening: 0, dt: 0.001, barnesHut: false });
    this.addBody(1, -1, 0, 0, -0.5, 0.045);
    this.addBody(1, 1, 0, 0, 0.5, 0.045);
  }

  loadRandomCluster(count = 60) {
    this.clear();
    Object.assign(this.config, { G: 1, softening: 0.1, dt: 0.004, barnesHut: true });
    const random = seeded(201);
    this.addBody(25, 0, 0, 0, 0, 0.33);
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const r = 1 + Math.sqrt(random()) * 10;
      const v = 0.7 * Math.sqrt(25 / r) * (0.7 + random() * 0.6);
      this.addBody(0.15 + random() * 0.6, Math.cos(a) * r, Math.sin(a) * r, -Math.sin(a) * v, Math.cos(a) * v, 0.035);
    }
  }

  loadGalaxyCollision() {
    this.clear();
    Object.assign(this.config, { G: 1, softening: 0.25, dt: 0.008, barnesHut: true });
    const random = seeded(407);
    for (const side of [-1, 1]) {
      const cx = side * 16;
      const cy = side * 3;
      const drift = -side * 2.5;
      this.addBody(125, cx, cy, drift, 0, 0.48);
      for (let i = 0; i < 75; i++) {
        const a = random() * Math.PI * 2;
        const r = 2 + Math.sqrt(random()) * 8;
        const v = side * Math.sqrt(125 / r);
        this.addBody(0.15 + random() * 0.25, cx + Math.cos(a) * r, cy + Math.sin(a) * r, drift - Math.sin(a) * v, Math.cos(a) * v, 0.045);
      }
    }
  }
}

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export function measure(bodies: BodyData[], config: Pick<SimulationConfig, 'G' | 'softening'>) {
  let energy = 0;
  let px = 0;
  let py = 0;
  let totalMass = 0;
  for (const [index, a] of bodies.entries()) {
    totalMass += a.mass;
    px += a.mass * a.vx;
    py += a.mass * a.vy;
    energy += 0.5 * a.mass * (a.vx * a.vx + a.vy * a.vy);
    for (let j = index + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const r = Math.hypot(a.x - b.x, a.y - b.y, config.softening);
      if (r) energy -= config.G * a.mass * b.mass / r;
    }
  }
  return { energy, momentum: Math.hypot(px, py), totalMass };
}
