"""Loopback HTTP and WebSocket service for Gravity Lab."""

import asyncio
from dataclasses import asdict, replace
import json
from math import isfinite
import os
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response

from simulation import DEFAULT_PRESET, PRESETS, Simulation


app = FastAPI(title="Gravity Lab Python backend")
sim = Simulation()
sim.load_preset(DEFAULT_PRESET)
preset = DEFAULT_PRESET
running = False
loop_task = None
clients = set()
send_lock = asyncio.Lock()
MAX_MESSAGE = 8192


def allowed_origin(origin):
    if not origin or origin == os.environ.get("GRAVITY_ALLOWED_ORIGIN"):
        return True
    try:
        url = urlsplit(origin)
        return url.scheme in {"http", "https"} and url.hostname in {"localhost", "127.0.0.1", "::1"}
    except ValueError:
        return False


@app.middleware("http")
async def origin_check(request, call_next):
    origin = request.headers.get("origin")
    if not allowed_origin(origin):
        return JSONResponse({"error": "Origin is not allowed"}, status_code=403)
    response = Response(status_code=204) if request.method == "OPTIONS" else await call_next(request)
    if origin:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        response.headers["Vary"] = "Origin"
    return response


def obj(value):
    if not isinstance(value, dict):
        raise ValueError("Expected an object")
    return value


def number(value, lo, hi, integer=False):
    if type(value) not in (int, float) or not lo <= value <= hi or not isfinite(value):
        raise ValueError("Number is outside the allowed range")
    if integer:
        if int(value) != value:
            raise ValueError("Expected a whole number")
        return int(value)
    return value


def configure(input_values):
    ranges = {
        "G": (0.01, 100), "softening": (0, 2), "dt": (0.0001, 0.02),
        "trailLength": (0, 360), "barnesHutTheta": (0, 1), "speed": (0.25, 3),
    }
    changes = {
        key: number(input_values[key], *bounds, integer=key == "trailLength")
        for key, bounds in ranges.items() if key in input_values
    }
    if "barnesHut" in input_values:
        if type(input_values["barnesHut"]) is not bool:
            raise ValueError("Barnes–Hut must be on or off")
        changes["barnesHut"] = input_values["barnesHut"]
    sim.config = replace(sim.config, **changes)
    for body in sim.bodies:
        excess = len(body.trail) - sim.config.trailLength
        if excess > 0:
            del body.trail[:excess]


def add_body(data):
    return sim.add_body(
        number(data.get("mass"), 0.001, 10000), number(data.get("x"), -5000, 5000),
        number(data.get("y"), -5000, 5000), number(data.get("vx"), -100, 100),
        number(data.get("vy"), -100, 100), number(data.get("radius"), 0, 10),
    )


def load(name):
    global running, preset
    if not isinstance(name, str) or name not in PRESETS:
        raise ValueError("Unknown preset")
    running = False
    preset = name
    sim.load_preset(name)


def snapshot(kind="state"):
    return dict(type=kind, preset=preset, bodies=sim.get_body_data(), config=asdict(sim.config), time=sim.time, running=running)


async def publish():
    if not clients:
        return
    async with send_lock:
        data = snapshot()
        targets = list(clients)
        results = await asyncio.gather(
            *(asyncio.wait_for(client.send_json(data), timeout=0.5) for client in targets),
            return_exceptions=True,
        )
        for client, result in zip(targets, results):
            if isinstance(result, Exception):
                clients.discard(client)


async def simulation_loop():
    while running and clients:
        ceiling = 32 if len(sim.bodies) > 32 else 180
        count = max(1, min(ceiling, round(sim.config.speed * 0.8 / 30 / sim.config.dt)))
        sim.advance(count)
        await publish()
        await asyncio.sleep(1 / 30)


def execute(message):
    global loop_task, running
    command = message.get("type")
    if command == "preset":
        load(message.get("preset"))
        return {"preset": preset, "bodies": len(sim.bodies)}
    if command == "addBody":
        return {"id": add_body(message)}
    if command == "config":
        configure(message)
        return {"config": asdict(sim.config)}
    if command == "reset":
        load("empty")
        return {}
    if command == "step":
        sim.advance(number(message.get("steps", 1), 1, 120, True))
        return {"bodies": len(sim.bodies)}
    if command == "play":
        running = True
        if loop_task is None or loop_task.done():
            loop_task = asyncio.create_task(simulation_loop())
        return {}
    if command == "pause":
        running = False
        return {}
    raise ValueError("Unknown command")


async def read_json(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_MESSAGE:
            raise HTTPException(413, "Request exceeds the size limit")
    try:
        return obj(json.loads(body)) if body else {}
    except (ValueError, UnicodeError) as error:
        raise HTTPException(400, "Invalid JSON request") from error


async def execute_rest(message):
    try:
        result = execute(message)
    except ValueError as error:
        return JSONResponse({"error": str(error)}, status_code=400)
    await publish()
    return {"success": True, **result}


@app.get("/api/health")
async def health():
    return {"status": "ok", "bodies": len(sim.bodies)}


@app.get("/api/sim/bodies")
async def get_bodies():
    return sim.get_body_data()


@app.post("/api/sim/add")
async def post_body(request: Request):
    return await execute_rest({**await read_json(request), "type": "addBody"})


@app.post("/api/sim/config")
async def post_config(request: Request):
    return await execute_rest({**await read_json(request), "type": "config"})


@app.post("/api/sim/step")
async def post_step(request: Request, steps: int | None = None):
    message = await read_json(request)
    if steps is not None and "steps" not in message:
        message["steps"] = steps
    return await execute_rest({**message, "type": "step"})


@app.post("/api/sim/reset")
async def post_reset():
    return await execute_rest({"type": "reset"})


@app.post("/api/sim/{name}")
async def post_preset(name: str):
    return await execute_rest({"type": "preset", "preset": name})


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    global running
    if not allowed_origin(websocket.headers.get("origin")) or len(clients) >= 12:
        await websocket.close(code=1008)
        return
    await websocket.accept()
    await websocket.send_json(snapshot("init"))
    clients.add(websocket)
    try:
        while True:
            data = await websocket.receive()
            if data["type"] == "websocket.disconnect":
                break
            try:
                payload = data.get("text")
                if not isinstance(payload, str) or len(payload.encode()) > MAX_MESSAGE:
                    raise ValueError("Expected a small JSON text message")
                execute(obj(json.loads(payload)))
                await publish()
            except ValueError as error:
                async with send_lock:
                    await websocket.send_json({"type": "error", "message": str(error)})
    except WebSocketDisconnect:
        pass
    finally:
        clients.discard(websocket)
        if not clients:
            running = False


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=os.environ.get("GRAVITY_HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "3002")), ws_max_size=MAX_MESSAGE)
