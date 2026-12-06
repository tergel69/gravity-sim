import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Simulation } from '../server/src/physics/simulation.ts';

test('the equal-mass figure-eight returns within a small error after one period', () => {
  const simulation = new Simulation();
  simulation.loadFigure8();
  const opening = simulation.getBodyData();
  for (let i = 0; i < 12652; i++) simulation.step();
  assert.equal(simulation.bodies.length, 3);
  for (let i = 0; i < 3; i++) {
    const body = simulation.bodies[i];
    assert.ok(Math.hypot(body.x - opening[i].x, body.y - opening[i].y) < 0.003);
  }
});

test('Barnes–Hut gives the same accelerations as direct summation at zero tolerance', () => {
  const simulation = new Simulation();
  for (let i = 0; i < 64; i++) {
    simulation.addBody(1 + (i % 4), (i % 8) * 0.5, Math.floor(i / 8), 0, 0, 0);
  }
  simulation.computeForcesDirect();
  const reference = simulation.bodies.map(({ ax, ay }) => [ax, ay]);
  simulation.config.barnesHutTheta = 0;
  simulation.computeForcesBarnesHut();
  simulation.bodies.forEach(({ ax, ay }, i) => {
    assert.ok(Math.hypot(ax - reference[i][0], ay - reference[i][1]) < 1e-10);
  });
});

test('merging overlapping bodies counts each mass and momentum once', () => {
  const simulation = new Simulation();
  simulation.addBody(1, -0.4, 0, 1, 0, 1);
  simulation.addBody(2, 0, 0, 2, 0, 1);
  simulation.addBody(3, 0.4, 0, 3, 0, 1);
  simulation.handleCollisions();
  assert.equal(simulation.bodies.length, 1);
  assert.equal(simulation.bodies[0].mass, 6);
  assert.ok(Math.abs(simulation.bodies[0].vx * 6 - 14) < 1e-12);
});

test('a consumed body cannot absorb another member of an overlap chain', () => {
  const simulation = new Simulation();
  for (let index = 0; index < 3; index++) simulation.addBody(1, index * 1.8, 0, index + 1, 0, 1);
  simulation.handleCollisions();
  assert.equal(simulation.bodies.length, 2);
  assert.equal(simulation.bodies.reduce((sum, body) => sum + body.mass, 0), 3);
  assert.equal(simulation.bodies.reduce((sum, body) => sum + body.vx * body.mass, 0), 6);
});

test('overlapping bodies merge before singular forces can separate them', () => {
  const simulation = new Simulation();
  simulation.config.softening = 0;
  simulation.addBody(1, 0, 0, 0, 0, 0.025);
  simulation.addBody(1, 0.001, 0, 0, 0, 0.025);
  simulation.step();
  assert.equal(simulation.bodies.length, 1);
  assert.equal(simulation.bodies[0].mass, 2);
  assert.ok(Math.abs(simulation.bodies[0].vx) < 1e-12);
});
