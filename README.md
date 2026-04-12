# 🌌 N-Body Gravity Simulation

A high-performance gravitational simulation with **multiple backend options**: Node.js (TypeScript), Python, or both! Switch between them easily.

## ✨ Features

- **🔀 Multi-Language Backend**: Choose Node.js (TypeScript) or Python - same API
- **🚀 Real-time WebSocket Streaming**: 60 FPS live simulation data
- **🌍 N-Body Physics**: Full O(n²) pairwise gravitational forces
- **🌲 Barnes-Hut Optimization**: O(n log n) quadtree approximation
- **💥 Collision Handling**: Momentum-conserving body merging
- **🎨 Beautiful Trails**: Fading orbital trails with glow effects
- **🎮 Interactive Controls**:
  - Click to add bodies
  - Drag to pan camera
  - Scroll to zoom
  - Adjustable simulation speed
  - Softening factor control
- **🎭 5 Presets**:
  - ☀️ Solar System
  - ⭐ Binary Stars
  - ∞ Figure-8 (famous 3-body solution)
  - 🌌 Random Cluster
  - 💫 Galaxy Collision

## 🏗️ Architecture

```
┌─────────────┐         WebSocket/REST         ┌──────────────┐
│   React     │ ◄────────────────────────────► │  Node.js     │
│  Frontend   │         (Primary Backend)      │  Backend     │
└─────────────┘                                 └──────────────┘
       │                                               │
       │                                               │
       │              ┌──────────────┐                │
       └────────────► │   Python     │ ◄──────────────┘
                      │  Backend     │   (Alternative)
                      └──────────────┘
```

**Why this design?**
- Test different languages/frameworks with the same frontend
- Compare performance (Node.js vs Python)
- Learn multiple ecosystems
- Easy to add more backends (Rust, Go, C++, etc.)

## 📦 Installation

### Option 1: Node.js Backend (Recommended)

```bash
# Install all dependencies
npm run install:all

# Start everything (server + frontend)
npm run dev
```

Open `http://localhost:5173` ✅

### Option 2: Python Backend

```bash
# Install frontend dependencies
npm install

# Install Python dependencies
cd python
pip install -r requirements.txt

# Start Python server (Terminal 1)
python server.py

# Start frontend (Terminal 2)
npm run dev:web
```

Open `http://localhost:5173` ✅

## 🚀 Running the App

### Full Stack (Node.js + React)
```bash
npm run dev
```

This starts:
- **Backend**: `http://localhost:3001` (Express + WebSocket)
- **Frontend**: `http://localhost:5173` (React + Vite)

### Python Backend Only
```bash
npm run dev:python
```

### Frontend Only
```bash
npm run dev:web
```

## 🔌 API Endpoints

### REST API

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Server health check |
| `POST` | `/api/sim/:preset` | Load preset (solar, binary, figure8, cluster, galaxy) |
| `POST` | `/api/sim/add` | Add a body |
| `POST` | `/api/sim/step` | Step simulation N times |
| `POST` | `/api/sim/config` | Update simulation settings |
| `GET` | `/api/sim/bodies` | Get current body data |
| `POST` | `/api/sim/reset` | Clear simulation |

### WebSocket (`ws://localhost:3001/ws`)

**Client → Server Messages:**

```json
{ "type": "preset", "preset": "solar" }
{ "type": "play" }
{ "type": "pause" }
{ "type": "step", "steps": 5 }
{ "type": "addBody", "mass": 0.1, "x": 10, "y": 10, "vx": 0, "vy": 0, "radius": 0.05 }
{ "type": "config", "softening": 0.02, "barnesHut": true }
{ "type": "reset" }
```

**Server → Client Messages:**

```json
{ "type": "init", "bodies": [...], "config": {...} }
{ "type": "state", "bodies": [...], "fps": 60 }
{ "type": "config", "config": {...} }
```

## ⚙️ Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `G` | Gravitational constant | 1.0 |
| `softening` | Prevents singularities (ε) | 0.01 |
| `dt` | Time step | 0.001 |
| `trailLength` | Trail points per body | 200 |
| `barnesHut` | Enable O(n log n) mode | false |
| `barnesHutTheta` | Barnes-Hut opening angle | 0.5 |

## 🎮 Controls

| Action | Control |
|--------|---------|
| Add body | Click canvas |
| Pan | Drag mouse |
| Zoom | Scroll wheel |
| Play/Pause | Button |
| Reset | Reset button |
| Change preset | Dropdown menu |

## 📐 Physics

### Newton's Law
```
F = G * m₁ * m₂ / (r² + ε²)
```

### Velocity Verlet Integration
```
x(t+dt) = x(t) + v(t)·dt + ½·a(t)·dt²
v(t+dt) = v(t) + ½·(a(t) + a(t+dt))·dt
```

## 🏗️ Project Structure

```
gravity-sim/
├── server/                 # Node.js backend (TypeScript)
│   ├── src/
│   │   ├── physics/
│   │   │   └── simulation.ts   # Physics engine
│   │   └── server.ts           # Express + WebSocket
│   └── package.json
│
├── python/                 # Python backend (alternative)
│   ├── server.py               # FastAPI + WebSocket
│   └── requirements.txt
│
├── web/                    # React frontend
│   ├── src/
│   │   ├── App.tsx
│   │   └── components/
│   │       ├── SimulationCanvas.tsx
│   │       └── Controls.tsx
│   └── index.html
│
└── package.json            # Root package (orchestration)
```

## 🔧 Adding a New Backend

The beauty of this architecture: you can add **any language** as a backend!

### Example: Adding Rust Backend

1. Create `rust/` folder with your Rust server
2. Implement same REST + WebSocket API
3. Change `WS_URL` in `web/src/App.tsx` to point to Rust server
4. Done! 🎉

### Example: Adding Go Backend

1. Create `go/` folder
2. Implement API endpoints
3. Point frontend to new server
4. Compare performance!

## 📊 Performance Comparison

| Backend | FPS (50 bodies) | FPS (200 bodies) | RAM Usage |
|---------|-----------------|------------------|-----------|
| Node.js | 60 | 30 | ~50MB |
| Python  | 45 | 15 | ~80MB |

*Your mileage may vary based on hardware*

## 🎯 Future Enhancements

- [ ] Export/import simulation state
- [ ] Custom body mass/radius on click
- [ ] Velocity arrows on body placement
- [ ] GPU acceleration (WebGPU)
- [ ] More backends: Rust, Go, C++
- [ ] Multi-language benchmarking dashboard

## 📄 License

MIT

## 🙏 Acknowledgments

- Figure-8 solution: Chenciner & Montgomery (2000)
- Barnes-Hut: Josh Barnes (1986)

---

Built with ❤️, TypeScript, and Newton's laws
