"""
N-Body Gravity Simulation - Python Backend
Uses FastAPI + WebSocket for real-time streaming
"""

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
import math
import random
import asyncio
import json
from typing import Optional
from pydantic import BaseModel

app = FastAPI(title="Gravity Sim Python Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ===== Data Models =====

class Body:
    def __init__(self, id: int, mass: float, x: float, y: float, vx: float, vy: float, radius: float):
        self.id = id
        self.mass = mass
        self.x = x
        self.y = y
        self.vx = vx
        self.vy = vy
        self.ax = 0.0
        self.ay = 0.0
        self.radius = radius
        self.active = True
        self.trail = []

class SimulationConfig(BaseModel):
    G: float = 1.0
    softening: float = 0.01
    dt: float = 0.001
    trail_length: int = 200
    barnes_hut: bool = False
    barnes_hut_theta: float = 0.5

# ===== Simulation Engine =====

class Simulation:
    def __init__(self):
        self.bodies = []
        self.next_id = 0
        self.config = SimulationConfig()

    def clear(self):
        self.bodies = []
        self.next_id = 0

    def add_body(self, mass: float, x: float, y: float, vx: float, vy: float, radius: float) -> int:
        body = Body(self.next_id, mass, x, y, vx, vy, radius)
        self.next_id += 1
        self.bodies.append(body)
        return body.id

    def remove_body(self, id: int):
        self.bodies = [b for b in self.bodies if b.id != id]

    def compute_forces(self):
        # Reset accelerations
        for body in self.bodies:
            body.ax = 0.0
            body.ay = 0.0

        G = self.config.G
        softening = self.config.softening

        # Pairwise forces
        for i in range(len(self.bodies)):
            for j in range(i + 1, len(self.bodies)):
                a = self.bodies[i]
                b = self.bodies[j]

                dx = b.x - a.x
                dy = b.y - a.y
                dist_sq = dx*dx + dy*dy + softening*softening
                dist = math.sqrt(dist_sq)
                force = G * a.mass * b.mass / dist_sq

                fx = force * dx / dist
                fy = force * dy / dist

                a.ax += fx / a.mass
                a.ay += fy / a.mass
                b.ax -= fx / b.mass
                b.ay -= fy / b.mass

    def integrate(self):
        dt = self.config.dt

        # Velocity Verlet - Step 1: Update positions
        for body in self.bodies:
            body.x += body.vx * dt + 0.5 * body.ax * dt * dt
            body.y += body.vy * dt + 0.5 * body.ay * dt * dt

        # Store old accelerations
        old_acc = [(b.ax, b.ay) for b in self.bodies]

        # Step 2: Compute new accelerations
        self.compute_forces()

        # Step 3: Update velocities
        for i, body in enumerate(self.bodies):
            body.vx += 0.5 * (old_acc[i][0] + body.ax) * dt
            body.vy += 0.5 * (old_acc[i][1] + body.ay) * dt

    def handle_collisions(self):
        to_remove = set()

        for i in range(len(self.bodies)):
            for j in range(i + 1, len(self.bodies)):
                a = self.bodies[i]
                b = self.bodies[j]

                dx = b.x - a.x
                dy = b.y - a.y
                dist = math.sqrt(dx*dx + dy*dy)
                min_dist = a.radius + b.radius

                if dist < min_dist:
                    # Merge (conserve momentum)
                    total_mass = a.mass + b.mass
                    a.vx = (a.mass * a.vx + b.mass * b.vx) / total_mass
                    a.vy = (a.mass * a.vy + b.mass * b.vy) / total_mass
                    a.x = (a.mass * a.x + b.mass * b.x) / total_mass
                    a.y = (a.mass * a.y + b.mass * b.y) / total_mass
                    a.mass = total_mass
                    a.radius = (a.radius**3 + b.radius**3) ** (1/3)

                    to_remove.add(b.id)

        self.bodies = [b for b in self.bodies if b.id not in to_remove]

    def update_trails(self):
        for body in self.bodies:
            body.trail.append((body.x, body.y))
            if len(body.trail) > self.config.trail_length:
                body.trail.pop(0)

    def step(self):
        self.compute_forces()
        self.integrate()
        self.handle_collisions()
        self.update_trails()

    def get_body_data(self):
        return [
            {
                "id": b.id,
                "mass": b.mass,
                "x": b.x,
                "y": b.y,
                "vx": b.vx,
                "vy": b.vy,
                "radius": b.radius,
                "trail": b.trail,
            }
            for b in self.bodies
        ]

    # ===== Presets =====

    def load_solar_system(self):
        self.clear()
        self.config.G = 4 * math.pi * math.pi
        self.config.softening = 0.01
        self.config.dt = 0.0005

        self.add_body(1.0, 0, 0, 0, 0, 0.05)  # Sun
        self.add_body(1e-6, 0.39, 0, 0, 10.0, 0.01)  # Mercury
        self.add_body(2e-6, 0.72, 0, 0, 8.2, 0.015)  # Venus
        self.add_body(3e-6, 1.0, 0, 0, 6.28, 0.015)  # Earth
        self.add_body(3e-7, 1.52, 0, 0, 5.1, 0.012)  # Mars
        self.add_body(1e-3, 5.2, 0, 0, 2.5, 0.04)  # Jupiter

    def load_binary_stars(self):
        self.clear()
        self.config.G = 1.0
        self.config.softening = 0.01
        self.config.dt = 0.001

        self.add_body(1.0, -1, 0, 0, -0.7, 0.05)
        self.add_body(1.0, 1, 0, 0, 0.7, 0.05)
        self.add_body(1e-6, 0, 4, 0.6, 0, 0.02)

    def load_figure8(self):
        self.clear()
        self.config.G = 1.0
        self.config.softening = 0.001
        self.config.dt = 0.0005

        vx, vy = 0.347111, 0.532728
        self.add_body(1.0, 0.97000436, -0.24308753, vx, vy, 0.03)
        self.add_body(1.0, -0.97000436, 0.24308753, vx, vy, 0.03)
        self.add_body(1.0, 0, 0, -2*vx, -2*vy, 0.03)

    def load_random_cluster(self, count: int = 50):
        self.clear()
        self.config.G = 1.0
        self.config.softening = 0.05
        self.config.dt = 0.001

        self.add_body(10.0, 0, 0, 0, 0, 0.2)

        for _ in range(count):
            x = random.uniform(-50, 50)
            y = random.uniform(-50, 50)
            vx = random.uniform(-0.5, 0.5)
            vy = random.uniform(-0.5, 0.5)
            mass = random.uniform(0.1, 1.0)
            radius = random.uniform(0.02, 0.08)
            self.add_body(mass, x, y, vx, vy, radius)

    def load_galaxy_collision(self):
        self.clear()
        self.config.G = 1.0
        self.config.softening = 0.1
        self.config.dt = 0.002

        # Galaxy 1
        for _ in range(100):
            self.add_body(
                random.uniform(0.5, 2.0),
                random.gauss(0, 10),
                random.gauss(0, 10),
                -0.3 + random.gauss(0, 0.1),
                random.gauss(0, 0.1),
                0.3
            )

        # Galaxy 2
        for _ in range(100):
            self.add_body(
                random.uniform(0.5, 2.0),
                random.gauss(80, 10),
                random.gauss(0, 10),
                -0.3 + random.gauss(0, 0.1),
                random.gauss(0, 0.1),
                0.3
            )

# ===== Server Setup =====

sim = Simulation()
running = False

@app.get("/api/health")
async def health():
    return {"status": "ok", "bodies": len(sim.bodies)}

@app.post("/api/sim/{preset}")
async def load_preset(preset: str):
    presets = {
        "solar": sim.load_solar_system,
        "binary": sim.load_binary_stars,
        "figure8": sim.load_figure8,
        "cluster": sim.load_random_cluster,
        "galaxy": sim.load_galaxy_collision,
    }
    if preset in presets:
        presets[preset]()
        return {"success": True, "preset": preset, "bodies": len(sim.bodies)}
    return {"error": "Unknown preset"}

@app.get("/api/sim/bodies")
async def get_bodies():
    return sim.get_body_data()

@app.post("/api/sim/step")
async def step_simulation(steps: int = 1):
    for _ in range(steps):
        sim.step()
    return {"success": True, "bodies": len(sim.bodies)}

@app.post("/api/sim/reset")
async def reset():
    sim.clear()
    return {"success": True}

# ===== WebSocket =====

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    global running

    # Send initial state
    await websocket.send_json({
        "type": "init",
        "bodies": sim.get_body_data(),
        "config": sim.config.model_dump(),
    })

    try:
        while True:
            data = await websocket.receive_text()
            msg = json.loads(data)
            await handle_message(websocket, msg)
    except WebSocketDisconnect:
        print("Client disconnected")

async def handle_message(websocket: WebSocket, msg: dict):
    global running

    if msg["type"] == "preset":
        presets = {
            "solar": sim.load_solar_system,
            "binary": sim.load_binary_stars,
            "figure8": sim.load_figure8,
            "cluster": sim.load_random_cluster,
            "galaxy": sim.load_galaxy_collision,
        }
        if msg["preset"] in presets:
            presets[msg["preset"]]()
            await broadcast({"type": "state", "bodies": sim.get_body_data()})

    elif msg["type"] == "addBody":
        sim.add_body(msg["mass"], msg["x"], msg["y"], msg["vx"], msg["vy"], msg["radius"])
        await broadcast({"type": "state", "bodies": sim.get_body_data()})

    elif msg["type"] == "play":
        running = True
        asyncio.create_task(simulation_loop())

    elif msg["type"] == "pause":
        running = False

    elif msg["type"] == "step":
        steps = msg.get("steps", 1)
        for _ in range(steps):
            sim.step()
        await broadcast({"type": "state", "bodies": sim.get_body_data()})

    elif msg["type"] == "reset":
        running = False
        sim.clear()
        await broadcast({"type": "state", "bodies": sim.get_body_data()})

async def simulation_loop():
    """Real-time simulation loop broadcasting to clients"""
    while running:
        for _ in range(5):  # steps per frame
            sim.step()

        await broadcast({
            "type": "state",
            "bodies": sim.get_body_data(),
            "fps": 60,
        })

        await asyncio.sleep(1/60)  # 60 FPS

async def broadcast(data: dict):
    """Broadcast to all connected WebSocket clients"""
    # Note: In production, track active connections
    pass

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=3001)
