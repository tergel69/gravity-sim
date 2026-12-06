"""Newtonian N-body model used by the Python service."""

from dataclasses import dataclass, field
from math import cos, hypot, isfinite, pi, sin, sqrt


MAX_BODIES = 256
DEFAULT_PRESET = "figure8"
PRESETS = {"figure8", "binary", "cluster", "galaxy", "empty"}


@dataclass
class Body:
    id: int
    mass: float
    x: float
    y: float
    vx: float
    vy: float
    radius: float
    ax: float = 0.0
    ay: float = 0.0
    trail: list = field(default_factory=list)


@dataclass
class Config:
    G: float = 1.0
    softening: float = 0.01
    dt: float = 0.001
    trailLength: int = 220
    barnesHut: bool = False
    barnesHutTheta: float = 0.5
    speed: float = 1.0


def softened_factor(distance_squared, gravity):
    return gravity / (distance_squared * sqrt(distance_squared)) if distance_squared > 0 else 0.0


def add_acceleration(body, x, y, mass, gravity, softening_squared):
    dx, dy = x - body.x, y - body.y
    factor = softened_factor(dx * dx + dy * dy + softening_squared, gravity) * mass
    body.ax += dx * factor
    body.ay += dy * factor


class Quad:
    def __init__(self, bodies, x, y, side, depth=0):
        self.x, self.y, self.side = x, y, side
        self.mass = sum(body.mass for body in bodies)
        self.cx = sum(body.mass * body.x for body in bodies) / self.mass
        self.cy = sum(body.mass * body.y for body in bodies) / self.mass
        self.children = []
        self.bodies = bodies
        if len(bodies) <= 4 or depth >= 24:
            return

        half = side / 2
        groups = [[], [], [], []]
        for body in bodies:
            quadrant = int(body.x >= x + half) + 2 * int(body.y >= y + half)
            groups[quadrant].append(body)
        self.bodies = []
        self.children = [
            Quad(group, x + index % 2 * half, y + index // 2 * half, half, depth + 1)
            for index, group in enumerate(groups) if group
        ]

    def accelerate(self, body, config):
        if not self.children:
            for other in self.bodies:
                if other is not body:
                    add_acceleration(body, other.x, other.y, other.mass, config.G, config.softening ** 2)
            return

        distance = hypot(self.cx - body.x, self.cy - body.y)
        contains = self.x <= body.x <= self.x + self.side and self.y <= body.y <= self.y + self.side
        if not contains and distance and self.side / distance < config.barnesHutTheta:
            add_acceleration(body, self.cx, self.cy, self.mass, config.G, config.softening ** 2)
        else:
            for child in self.children:
                child.accelerate(body, config)


def seeded(seed):
    while True:
        seed = (seed * 1664525 + 1013904223) & 0xFFFFFFFF
        yield seed / (2 ** 32)


class Simulation:
    def __init__(self):
        self.config = Config()
        self.clear()

    def clear(self):
        self.bodies = []
        self.next_id = 0
        self.time = 0.0
        self.check_initial_overlaps = False

    def add_body(self, mass, x, y, vx, vy, radius):
        if not all(isfinite(value) for value in (mass, x, y, vx, vy, radius)) or mass <= 0 or radius < 0:
            raise ValueError("Invalid body")
        if len(self.bodies) >= MAX_BODIES:
            raise ValueError("The field is full")
        body = Body(self.next_id, mass, x, y, vx, vy, radius, trail=[(x, y)])
        self.bodies.append(body)
        self.check_initial_overlaps = True
        self.next_id += 1
        return body.id

    def compute_forces(self):
        for body in self.bodies:
            body.ax = body.ay = 0.0

        config = self.config
        if config.barnesHut and len(self.bodies) > 32:
            xs = [body.x for body in self.bodies]
            ys = [body.y for body in self.bodies]
            x, y = min(xs) - 0.001, min(ys) - 0.001
            side = max(max(xs) - x, max(ys) - y) + 0.001
            tree = Quad(self.bodies, x, y, side)
            for body in self.bodies:
                tree.accelerate(body, config)
            return

        for index, a in enumerate(self.bodies):
            for j in range(index + 1, len(self.bodies)):
                b = self.bodies[j]
                dx, dy = b.x - a.x, b.y - a.y
                factor = softened_factor(dx * dx + dy * dy + config.softening ** 2, config.G)
                a.ax += dx * factor * b.mass
                a.ay += dy * factor * b.mass
                b.ax -= dx * factor * a.mass
                b.ay -= dy * factor * a.mass

    def handle_collisions(self):
        merged = False
        for i, a in enumerate(self.bodies):
            j = i + 1
            while j < len(self.bodies):
                b = self.bodies[j]
                if (a.x - b.x) ** 2 + (a.y - b.y) ** 2 >= (a.radius + b.radius) ** 2:
                    j += 1
                    continue
                total = a.mass + b.mass
                a.vx = (a.vx * a.mass + b.vx * b.mass) / total
                a.vy = (a.vy * a.mass + b.vy * b.mass) / total
                a.x = (a.x * a.mass + b.x * b.mass) / total
                a.y = (a.y * a.mass + b.y * b.mass) / total
                a.mass = total
                a.radius = (a.radius ** 3 + b.radius ** 3) ** (1 / 3)
                self.bodies.pop(j)
                merged = True
        return merged

    def step(self, record_trail=True):
        dt = self.config.dt
        if self.check_initial_overlaps:
            self.handle_collisions()
        self.compute_forces()
        old_acceleration = [(body.ax, body.ay) for body in self.bodies]
        for body in self.bodies:
            body.x += body.vx * dt + 0.5 * body.ax * dt * dt
            body.y += body.vy * dt + 0.5 * body.ay * dt * dt
        self.compute_forces()
        for body, (ax, ay) in zip(self.bodies, old_acceleration):
            body.vx += 0.5 * (ax + body.ax) * dt
            body.vy += 0.5 * (ay + body.ay) * dt
        self.check_initial_overlaps = self.handle_collisions()
        self.time += dt
        if record_trail:
            for body in self.bodies:
                if self.config.trailLength > 0:
                    body.trail.append((body.x, body.y))
                excess = len(body.trail) - self.config.trailLength
                if excess > 0:
                    del body.trail[:excess]

    def advance(self, steps):
        for index in range(steps):
            self.step(index == steps - 1)

    def get_body_data(self):
        return [
            dict(id=b.id, mass=b.mass, x=b.x, y=b.y, vx=b.vx, vy=b.vy, radius=b.radius, trail=list(b.trail))
            for b in self.bodies
        ]

    def load_preset(self, preset):
        if preset not in PRESETS:
            raise ValueError("Unknown preset")
        self.clear()
        self.config = Config(speed=self.config.speed, trailLength=self.config.trailLength)
        if preset == "figure8":
            self.config.dt, self.config.softening = 0.0005, 0
            vx, vy = 0.466203685, 0.43236573
            self.add_body(1, 0.97000436, -0.24308753, vx, vy, 0.025)
            self.add_body(1, -0.97000436, 0.24308753, vx, vy, 0.025)
            self.add_body(1, 0, 0, -2 * vx, -2 * vy, 0.025)
        elif preset == "binary":
            self.config.softening = 0
            self.add_body(1, -1, 0, 0, -0.5, 0.045)
            self.add_body(1, 1, 0, 0, 0.5, 0.045)
        elif preset == "cluster":
            self.load_cluster()
        elif preset == "galaxy":
            self.load_galaxy()

    def load_cluster(self):
        self.config.dt, self.config.softening, self.config.barnesHut = 0.004, 0.1, True
        random = seeded(201)
        self.add_body(25, 0, 0, 0, 0, 0.33)
        for _ in range(60):
            angle = next(random) * pi * 2
            radius = 1 + sqrt(next(random)) * 10
            speed = 0.7 * sqrt(25 / radius) * (0.7 + next(random) * 0.6)
            self.add_body(
                0.15 + next(random) * 0.6, cos(angle) * radius, sin(angle) * radius,
                -sin(angle) * speed, cos(angle) * speed, 0.035,
            )

    def load_galaxy(self):
        self.config.dt, self.config.softening, self.config.barnesHut = 0.008, 0.25, True
        random = seeded(407)
        for side in (-1, 1):
            cx, cy, drift = side * 16, side * 3, -side * 2.5
            self.add_body(125, cx, cy, drift, 0, 0.48)
            for _ in range(75):
                angle = next(random) * pi * 2
                radius = 2 + sqrt(next(random)) * 8
                speed = side * sqrt(125 / radius)
                self.add_body(
                    0.15 + next(random) * 0.25, cx + cos(angle) * radius, cy + sin(angle) * radius,
                    drift - sin(angle) * speed, cos(angle) * speed, 0.045,
                )
