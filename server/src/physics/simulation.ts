// ===== N-Body Physics Engine (TypeScript/Node.js) =====

export interface Body {
  id: number;
  mass: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  radius: number;
  active: boolean;
  trail: [number, number][];
}

export interface SimulationConfig {
  G: number;
  softening: number;
  dt: number;
  trailLength: number;
  barnesHut: boolean;
  barnesHutTheta: number;
}

export class Simulation {
  bodies: Body[] = [];
  config: SimulationConfig;
  private nextId = 0;

  constructor() {
    this.config = {
      G: 1.0,
      softening: 0.01,
      dt: 0.001,
      trailLength: 200,
      barnesHut: false,
      barnesHutTheta: 0.5,
    };
  }

  clear() {
    this.bodies = [];
    this.nextId = 0;
  }

  addBody(mass: number, x: number, y: number, vx: number, vy: number, radius: number): number {
    const body: Body = {
      id: this.nextId++,
      mass, x, y, vx, vy,
      ax: 0, ay: 0,
      radius,
      active: true,
      trail: [],
    };
    this.bodies.push(body);
    return body.id;
  }

  removeBody(id: number) {
    this.bodies = this.bodies.filter(b => b.id !== id);
  }

  // ===== Physics Core =====

  computeForces() {
    // Reset accelerations
    for (const body of this.bodies) {
      body.ax = 0;
      body.ay = 0;
    }

    if (this.config.barnesHut && this.bodies.length > 50) {
      this.computeForcesBarnesHut();
    } else {
      this.computeForcesDirect();
    }
  }

  computeForcesDirect() {
    const { G, softening } = this.config;

    for (let i = 0; i < this.bodies.length; i++) {
      for (let j = i + 1; j < this.bodies.length; j++) {
        const a = this.bodies[i];
        const b = this.bodies[j];

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy + softening * softening;
        const dist = Math.sqrt(distSq);
        const force = G * a.mass * b.mass / distSq;

        const fx = force * dx / dist;
        const fy = force * dy / dist;

        a.ax += fx / a.mass;
        a.ay += fy / a.mass;
        b.ax -= fx / b.mass;
        b.ay -= fy / b.mass;
      }
    }
  }

  computeForcesBarnesHut() {
    // Simplified Barnes-Hut (quadtree approximation)
    const { G, softening, barnesHutTheta } = this.config;

    // Build quadtree
    const tree = this.buildQuadtree();

    // Compute forces using tree
    for (const body of this.bodies) {
      let fx = 0, fy = 0;
      this.computeForceFromTree(tree, body, barnesHutTheta, softening, (dfx, dfy) => {
        fx += dfx;
        fy += dfy;
      });
      body.ax = fx;
      body.ay = fy;
    }
  }

  buildQuadtree(): QuadTreeNode {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const b of this.bodies) {
      if (b.x < minX) minX = b.x;
      if (b.x > maxX) maxX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.y > maxY) maxY = b.y;
    }

    const size = Math.max(maxX - minX, maxY - minY) * 1.1 + 1;
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    return new QuadTreeNode(midX - size/2, midY - size/2, size);
  }

  computeForceFromTree(
    node: QuadTreeNode,
    body: Body,
    theta: number,
    softening: number,
    callback: (fx: number, fy: number) => void
  ) {
    const dx = node.comX - body.x;
    const dy = node.comY - body.y;
    const distSq = dx * dx + dy * dy + softening * softening;
    const dist = Math.sqrt(distSq);

    if (node.isLeaf() || node.size / dist < theta) {
      if (node.totalMass > 0 && dist > 0.001) {
        const force = this.config.G * node.totalMass / distSq;
        callback(force * dx / dist, force * dy / dist);
      }
      return;
    }

    for (const child of node.children) {
      if (child && child.totalMass > 0) {
        this.computeForceFromTree(child, body, theta, softening, callback);
      }
    }
  }

  integrate(dt: number) {
    // Velocity Verlet integration
    // Step 1: Update positions
    for (const body of this.bodies) {
      body.x += body.vx * dt + 0.5 * body.ax * dt * dt;
      body.y += body.vy * dt + 0.5 * body.ay * dt * dt;
    }

    // Store old accelerations
    const oldAcc = this.bodies.map(b => ({ ax: b.ax, ay: b.ay }));

    // Step 2: Compute new accelerations
    this.computeForces();

    // Step 3: Update velocities
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      b.vx += 0.5 * (oldAcc[i].ax + b.ax) * dt;
      b.vy += 0.5 * (oldAcc[i].ay + b.ay) * dt;
    }
  }

  handleCollisions() {
    const toRemove = new Set<number>();

    for (let i = 0; i < this.bodies.length; i++) {
      for (let j = i + 1; j < this.bodies.length; j++) {
        const a = this.bodies[i];
        const b = this.bodies[j];

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const minDist = a.radius + b.radius;

        if (dist < minDist) {
          // Merge bodies (conserve momentum)
          const totalMass = a.mass + b.mass;
          a.vx = (a.mass * a.vx + b.mass * b.vx) / totalMass;
          a.vy = (a.mass * a.vy + b.mass * b.vy) / totalMass;
          a.x = (a.mass * a.x + b.mass * b.x) / totalMass;
          a.y = (a.mass * a.y + b.mass * b.y) / totalMass;
          a.mass = totalMass;
          a.radius = Math.cbrt(a.radius ** 3 + b.radius ** 3);

          toRemove.add(b.id);
        }
      }
    }

    this.bodies = this.bodies.filter(b => !toRemove.has(b.id));
  }

  updateTrails() {
    for (const body of this.bodies) {
      body.trail.push([body.x, body.y]);
      if (body.trail.length > this.config.trailLength) {
        body.trail.shift();
      }
    }
  }

  step(dt?: number) {
    const stepDt = dt ?? this.config.dt;
    this.computeForces();
    this.integrate(stepDt);
    this.handleCollisions();
    this.updateTrails();
  }

  getBodyData() {
    return this.bodies.map(b => ({
      id: b.id,
      mass: b.mass,
      x: b.x,
      y: b.y,
      vx: b.vx,
      vy: b.vy,
      radius: b.radius,
      trail: b.trail,
    }));
  }

  // ===== Presets =====

  loadSolarSystem() {
    this.clear();
    this.config.G = 4 * Math.PI * Math.PI;
    this.config.softening = 0.01;
    this.config.dt = 0.0005;

    this.addBody(1.0, 0, 0, 0, 0, 0.05); // Sun
    this.addBody(1e-6, 0.39, 0, 0, 10.0, 0.01); // Mercury
    this.addBody(2e-6, 0.72, 0, 0, 8.2, 0.015); // Venus
    this.addBody(3e-6, 1.0, 0, 0, 6.28, 0.015); // Earth
    this.addBody(3e-7, 1.52, 0, 0, 5.1, 0.012); // Mars
    this.addBody(1e-3, 5.2, 0, 0, 2.5, 0.04); // Jupiter
  }

  loadBinaryStars() {
    this.clear();
    this.config.G = 1.0;
    this.config.softening = 0.01;
    this.config.dt = 0.001;

    this.addBody(1.0, -1, 0, 0, -0.7, 0.05);
    this.addBody(1.0, 1, 0, 0, 0.7, 0.05);
    this.addBody(1e-6, 0, 4, 0.6, 0, 0.02);
  }

  loadFigure8() {
    this.clear();
    this.config.G = 1.0;
    this.config.softening = 0.001;
    this.config.dt = 0.0005;

    const vx = 0.347111, vy = 0.532728;
    this.addBody(1.0, 0.97000436, -0.24308753, vx, vy, 0.03);
    this.addBody(1.0, -0.97000436, 0.24308753, vx, vy, 0.03);
    this.addBody(1.0, 0, 0, -2*vx, -2*vy, 0.03);
  }

  loadRandomCluster(count: number = 50) {
    this.clear();
    this.config.G = 1.0;
    this.config.softening = 0.05;
    this.config.dt = 0.001;

    this.addBody(10.0, 0, 0, 0, 0, 0.2);

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 100;
      const y = (Math.random() - 0.5) * 100;
      const vx = (Math.random() - 0.5);
      const vy = (Math.random() - 0.5);
      const mass = 0.1 + Math.random() * 0.9;
      const radius = 0.02 + Math.random() * 0.06;
      this.addBody(mass, x, y, vx, vy, radius);
    }
  }

  loadGalaxyCollision() {
    this.clear();
    this.config.G = 1.0;
    this.config.softening = 0.1;
    this.config.dt = 0.002;

    // Galaxy 1
    for (let i = 0; i < 100; i++) {
      this.addBody(
        0.5 + Math.random() * 1.5,
        gaussRandom(0, 10),
        gaussRandom(0, 10),
        -0.3 + gaussRandom(0, 0.1),
        gaussRandom(0, 0.1),
        0.3
      );
    }

    // Galaxy 2
    for (let i = 0; i < 100; i++) {
      this.addBody(
        0.5 + Math.random() * 1.5,
        gaussRandom(80, 10),
        gaussRandom(0, 10),
        -0.3 + gaussRandom(0, 0.1),
        gaussRandom(0, 0.1),
        0.3
      );
    }
  }
}

// ===== Quadtree for Barnes-Hut =====

class QuadTreeNode {
  x: number;
  y: number;
  size: number;
  totalMass = 0;
  comX = 0;
  comY = 0;
  bodyIndex = -1;
  children: (QuadTreeNode | null)[] = [null, null, null, null];

  constructor(x: number, y: number, size: number) {
    this.x = x;
    this.y = y;
    this.size = size;
  }

  isLeaf(): boolean {
    return this.children[0] === null;
  }
}

// ===== Utility =====

function gaussRandom(mean: number, std: number): number {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return mean + z * std;
}
