# Gravity Lab

An interactive, planar N-body simulation. Open the browser workbench on the equal-mass figure-eight, try a circular binary or a seeded star cluster, and launch bodies by dragging out their initial velocity. The galaxy encounter is an idealized pair of rotating disks.

## Run

Use Node.js 22.13 or newer.

```sh
npm ci
npm run dev:web
```

Open [localhost:5173](http://localhost:5173). The Browser engine works locally. Both optional engines implement the same model and can be selected in the engine menu.

- **Node.js** uses port 3001. Run `npm --prefix server ci`, then `npm run dev:server`.
- **Python** uses port 3002. In an activated Python 3.11+ virtual environment, run `python -m pip install -r python/requirements.txt`, then `npm run dev:python`.

The backends bind to loopback by default. For a hosted workbench, configure the backend listener and its allowed web origin with `GRAVITY_HOST` and `GRAVITY_ALLOWED_ORIGIN`. Set `VITE_GRAVITY_NODE_WS` or `VITE_GRAVITY_PYTHON_WS` to the corresponding WebSocket address before building the frontend. Remote sessions share one field per backend.

## Model

The solver uses fixed-step velocity Verlet integration and softened Newtonian gravity. Direct pairwise summation is the default for small systems. Barnes–Hut can approximate larger systems, with zero tolerance evaluating every pair. Overlapping bodies merge and conserve mass and linear momentum. Mechanical energy can change during a merge.

The default figure-eight uses the [published equal-mass initial conditions](https://perso.imcce.fr/alain-chenciner/huit.pdf) in dimensionless units. The dotted reference shows one period of the unsoftened orbit. Energy and momentum are readouts from the current system.

## Verify

```sh
npm test
npm run build
npm --prefix server run build
python -m unittest discover -s python
```
